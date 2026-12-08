import { Injectable, Logger } from '@nestjs/common';
import {
  ImportedLineStatus,
  OccurrenceStatus,
  Prisma,
  RecurringTrackingMode,
  type ImportedTransaction,
} from '@finnit/database';
import {
  ENTRY_PAYMENT_WINDOW_DAYS,
  entryPaymentMatch,
} from '@finnit/rules/entry-suggestion';
import type { CandidateOccurrence } from '@finnit/rules/statement-matching';

import {
  ConflictError,
  LenderPaymentSplitError,
  NotFoundError,
  ValidationError,
} from '../../common/exceptions/graphql-error.exception';
import { addDays } from '../../common/utils/local-date.util';
import { PrismaService } from '../../services/prisma.service';
import { LoanLinksService } from '../debts/loan-links.service';
import { RecurringExpensesService } from '../recurring-expenses/recurring-expenses.service';
import { DEBIT_KINDS } from '../statements/parsing/parsed-statement';
import { occurrenceRef } from '../sync/handlers/refs';
import type { ScreenshotLinePayment } from './dto/screenshot.dto';
import { lineRawOf, mayPropose, type LineRaw } from './screenshot-line-raw';

/** upcomingPayments' longest range. */
const MAX_RANGE_DAYS = 400;

type PaymentInfo = Omit<ScreenshotLinePayment, 'suggested'>;

/** A line that was saved and pays a scheduled payment. */
export interface PaymentToLink {
  lineId: string;
  transactionId: string;
  occurrenceId: string;
}

/**
 * The scheduled payments (a recurring expense's or a loan's) a
 * screenshot's lines pay, as the expense form's "Es el pago de…": the
 * pending expense lines that look like one get it proposed (the
 * `suggestEntryFields` rule, never the same payment twice), the user can
 * pick another or none, and saving the screenshot pays them with the
 * movements it creates.
 */
@Injectable()
export class ScreenshotPaymentsService {
  private readonly logger = new Logger(ScreenshotPaymentsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly recurring: RecurringExpensesService,
    private readonly loanLinks: LoanLinksService,
  ) {}

  /**
   * Proposes a payment to the screenshot's pending expense lines (only
   * `lineIds` when given) that have none chosen by the user; a proposal on
   * a line that no longer fits goes.
   */
  async suggest(
    userId: string,
    importId: string,
    lineIds?: string[],
  ): Promise<void> {
    const shot = await this.prisma.screenshotImport.findUnique({
      where: { id: importId },
      select: { accountId: true, account: { select: { currency: true } } },
    });
    if (!shot?.accountId || !shot.account) return;
    const lines = await this.prisma.importedTransaction.findMany({
      where: { screenshotImportId: importId },
      orderBy: { importedAt: 'asc' },
    });
    const inScope = (line: ImportedTransaction) =>
      (!lineIds || lineIds.includes(line.id)) &&
      mayPropose(lineRawOf(line.raw));
    const proposable = lines.filter(
      (line) =>
        inScope(line) &&
        line.status === ImportedLineStatus.pending &&
        DEBIT_KINDS.has(line.kind) &&
        Number(line.amount) > 0,
    );
    // Payments other lines already pay (chosen, or proposed out of scope).
    const taken = new Set(
      lines
        .filter(
          (line) =>
            !inScope(line) && line.status !== ImportedLineStatus.ignored,
        )
        .flatMap((line) => lineRawOf(line.raw).pays?.id ?? []),
    );
    const candidates = proposable.length
      ? await this.candidates(
          userId,
          shot.accountId,
          shot.account.currency,
          proposable.map((line) => line.date),
        )
      : [];

    for (const line of lines.filter(inScope)) {
      const raw = lineRawOf(line.raw);
      let id: string | null = null;
      if (proposable.includes(line)) {
        const open = candidates.filter((c) => !taken.has(c.id));
        // The reconciliation's clear match, else the expense form's rule.
        id =
          open.find((c) => c.id === line.matchedOccurrenceId)?.id ??
          entryPaymentMatch(
            {
              date: line.date,
              amount: Number(line.amount),
              text: line.merchant ?? line.description ?? '',
            },
            open,
          );
        if (id) taken.add(id);
      }
      if ((raw.pays?.id ?? null) === id) continue;
      const next: LineRaw = { ...raw };
      if (id) next.pays = { id, suggested: true };
      else delete next.pays;
      await this.prisma.importedTransaction.update({
        where: { id: line.id },
        data: { raw: next as unknown as Prisma.InputJsonValue },
      });
    }
  }

  /**
   * The payments the lines' dates may pay: open ones (and those marked paid
   * by hand without a movement, not loans'), of an expense on this account
   * or on none, in its currency (or charged in another one).
   */
  private async candidates(
    userId: string,
    accountId: string,
    currency: string,
    dates: Date[],
  ): Promise<CandidateOccurrence[]> {
    const times = dates.map((date) => date.getTime());
    const to = addDays(new Date(Math.max(...times)), ENTRY_PAYMENT_WINDOW_DAYS);
    let from = addDays(
      new Date(Math.min(...times)),
      -ENTRY_PAYMENT_WINDOW_DAYS,
    );
    const earliest = addDays(to, -MAX_RANGE_DAYS);
    if (from < earliest) from = earliest;
    const payments = (
      await this.recurring.upcomingPayments(userId, { from, to })
    ).filter((p) => {
      const expense = p.recurringExpense;
      return (
        p.occurrenceId &&
        (!expense.accountId || expense.accountId === accountId) &&
        (expense.currency === currency || Boolean(expense.originalCurrency)) &&
        (p.status === OccurrenceStatus.upcoming ||
          p.status === OccurrenceStatus.missed ||
          (p.status === OccurrenceStatus.paid &&
            !p.transactionId &&
            !expense.debtId))
      );
    });
    // A purchase whose whole charge is on the card: the card bills it.
    const debtIds = [
      ...new Set(payments.flatMap((p) => p.recurringExpense.debtId ?? [])),
    ];
    const billedByCard = new Set(
      debtIds.length
        ? (
            await this.prisma.debt.findMany({
              where: {
                id: { in: debtIds },
                purchaseTransactionId: { not: null },
                reversalTransactionId: null,
              },
              select: { id: true },
            })
          ).map((d) => d.id)
        : [],
    );
    return payments
      .filter(
        (p) =>
          !p.recurringExpense.debtId ||
          !billedByCard.has(p.recurringExpense.debtId),
      )
      .map((p) => ({
        id: p.occurrenceId!,
        dueDate: p.dueDate,
        expectedAmount: p.expectedAmount,
        expenseName: p.recurringExpense.name,
        merchantPattern: p.recurringExpense.merchantPattern ?? null,
        isVariableAmount: p.recurringExpense.isVariableAmount,
        originalCurrency: p.recurringExpense.originalCurrency ?? null,
      }));
  }

  /**
   * The payment a user picked for a line (virtual ids too): theirs, still
   * payable and not paid by another line of the screenshot. Returns its id.
   */
  async choose(
    userId: string,
    line: { id: string; screenshotImportId: string | null },
    pays: string,
  ): Promise<string> {
    const id = await occurrenceRef(
      { prisma: this.prisma, recurring: this.recurring },
      userId,
      pays,
    );
    const occurrence = await this.prisma.recurringOccurrence.findFirst({
      where: { id, recurringExpense: { userId } },
      include: {
        recurringExpense: { select: { debtId: true, trackingMode: true } },
      },
    });
    if (!occurrence) throw new NotFoundError('Recurring payment not found');
    const expense = occurrence.recurringExpense;
    const payable =
      expense.trackingMode !== RecurringTrackingMode.reminder &&
      (occurrence.status === OccurrenceStatus.upcoming ||
        occurrence.status === OccurrenceStatus.missed ||
        (occurrence.status === OccurrenceStatus.paid &&
          !occurrence.transactionId &&
          !expense.debtId));
    if (!payable) {
      throw new ValidationError('This payment cannot be paid with a movement');
    }
    const others = await this.prisma.importedTransaction.findMany({
      where: {
        screenshotImportId: line.screenshotImportId,
        id: { not: line.id },
        status: { not: ImportedLineStatus.ignored },
      },
      select: { raw: true },
    });
    if (others.some((other) => lineRawOf(other.raw).pays?.id === id)) {
      throw new ConflictError(
        'Another movement of the screenshot already pays it',
      );
    }
    return id;
  }

  /** What the lines' payments are, to show them. */
  async describe(
    userId: string,
    ids: string[],
  ): Promise<Map<string, PaymentInfo>> {
    if (ids.length === 0) return new Map();
    const rows = await this.prisma.recurringOccurrence.findMany({
      where: { id: { in: [...new Set(ids)] }, recurringExpense: { userId } },
      select: {
        id: true,
        dueDate: true,
        expectedAmount: true,
        recurringExpense: {
          select: { id: true, name: true, currency: true, debtId: true },
        },
      },
    });
    return new Map(
      rows.map((row) => [
        row.id,
        {
          occurrenceId: row.id,
          expenseId: row.recurringExpense.id,
          debtId: row.recurringExpense.debtId,
          name: row.recurringExpense.name,
          dueDate: row.dueDate,
          amount: Number(row.expectedAmount),
          currency: row.recurringExpense.currency,
        },
      ]),
    );
  }

  /**
   * Pays each payment with the movement its line created, as the expense
   * form does: a loan's through `linkLoanPayment` (a personal loan's with
   * another amount needs "Pagar a …": needsReceiver), a recurring one's as
   * `markRecurringPaymentPaid`. One failing leaves its movement saved and
   * unlinked; the reasons come back by line.
   */
  async link(
    userId: string,
    items: PaymentToLink[],
  ): Promise<Map<string, NonNullable<LineRaw['payFailed']>>> {
    const failed = new Map<string, NonNullable<LineRaw['payFailed']>>();
    for (const item of items) {
      try {
        const occurrence = await this.prisma.recurringOccurrence.findFirst({
          where: { id: item.occurrenceId, recurringExpense: { userId } },
          select: { recurringExpense: { select: { debtId: true } } },
        });
        // Deleted meanwhile: nothing to pay (the review showed none).
        if (!occurrence) continue;
        if (occurrence.recurringExpense.debtId) {
          await this.loanLinks.link(
            userId,
            item.occurrenceId,
            item.transactionId,
          );
        } else {
          await this.recurring.markOccurrencePaid(
            item.occurrenceId,
            userId,
            item.transactionId,
          );
        }
      } catch (error) {
        const reason =
          error instanceof LenderPaymentSplitError &&
          error.extensions.reason === 'needsReceiver'
            ? 'needsReceiver'
            : 'failed';
        if (reason === 'failed') {
          this.logger.warn(
            `Screenshot line ${item.lineId}: payment not linked (${(error as Error).message})`,
          );
        }
        failed.set(item.lineId, reason);
      }
    }
    return failed;
  }
}
