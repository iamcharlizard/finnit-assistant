import { Injectable } from '@nestjs/common';
import {
  OccurrenceMatchSource,
  OccurrenceStatus,
  RecurringMatchStatus,
  RecurringTrackingMode,
  TransactionType,
} from '@finnit/database';
import {
  doubtfulOccurrenceMatches,
  OCCURRENCE_DATE_WINDOW_DAYS,
} from '@finnit/rules/statement-matching';

import { PrismaService } from '../../services/prisma.service';
import {
  ConflictError,
  NotFoundError,
} from '../../common/exceptions/graphql-error.exception';
import { toLocalDateOnly } from '../../common/utils/local-date.util';
import { movementText } from './expense-candidates';
import { RecurringExpensesService } from './recurring-expenses.service';
import { addDays } from './schedule.util';

/**
 * Doubtful matches between synced movements and recurring payments: a
 * charge that names the payment and falls near its date but whose amount is
 * off (a price change, or charged in another currency). The sync links clear
 * matches itself; these wait for the user ("Coincidencia por confirmar").
 * Loans have their own matching and are left out.
 */
@Injectable()
export class RecurringMatchesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly recurring: RecurringExpensesService,
  ) {}

  /** After a sync: the movements it created that may pay a payment. Returns how many were found. */
  async suggest(userId: string, transactionIds: string[]): Promise<number> {
    if (transactionIds.length === 0) return 0;
    const movements = await this.prisma.transaction.findMany({
      where: {
        id: { in: transactionIds },
        userId,
        type: TransactionType.expense,
        cancelledAt: null,
        recurringPayment: { is: null },
        debtPayments: { none: {} },
      },
      select: {
        id: true,
        accountId: true,
        txnDate: true,
        amount: true,
        merchantName: true,
        description: true,
      },
    });
    if (movements.length === 0) return 0;
    const dates = movements.map((m) => toLocalDateOnly(m.txnDate).getTime());
    const from = addDays(
      new Date(Math.min(...dates)),
      -OCCURRENCE_DATE_WINDOW_DAYS,
    );
    const to = addDays(
      new Date(Math.max(...dates)),
      OCCURRENCE_DATE_WINDOW_DAYS,
    );
    const occurrences = await this.prisma.recurringOccurrence.findMany({
      where: {
        dueDate: { gte: from, lte: to },
        OR: [
          {
            status: {
              in: [OccurrenceStatus.upcoming, OccurrenceStatus.missed],
            },
          },
          { status: OccurrenceStatus.paid, transactionId: null },
        ],
        // One question per payment at a time.
        matchSuggestions: { none: { status: RecurringMatchStatus.pending } },
        recurringExpense: {
          userId,
          debtId: null,
          trackingMode: { not: RecurringTrackingMode.reminder },
        },
      },
      include: { recurringExpense: true },
    });
    if (occurrences.length === 0) return 0;

    const found: {
      occurrenceId: string;
      transactionId: string;
      reason: string;
    }[] = [];
    const taken = new Set<string>();
    for (const accountId of new Set(movements.map((m) => m.accountId))) {
      const candidates = occurrences.filter(
        (o) =>
          !taken.has(o.id) &&
          (o.recurringExpense.accountId === accountId ||
            o.recurringExpense.accountId === null),
      );
      const matches = doubtfulOccurrenceMatches(
        movements
          .filter((m) => m.accountId === accountId)
          .map((m) => ({
            id: m.id,
            date: toLocalDateOnly(m.txnDate),
            amount: Number(m.amount),
            text: movementText(m),
          })),
        candidates.map((o) => ({
          id: o.id,
          dueDate: o.dueDate,
          expectedAmount: Number(o.expectedAmount),
          expenseName: o.recurringExpense.name,
          merchantPattern: o.recurringExpense.merchantPattern,
          isVariableAmount: o.recurringExpense.isVariableAmount,
          originalCurrency: o.recurringExpense.originalCurrency,
        })),
      );
      for (const match of matches) {
        taken.add(match.occurrenceId);
        found.push(match);
      }
    }
    if (found.length === 0) return 0;
    const { count } = await this.prisma.recurringMatchSuggestion.createMany({
      data: found.map((f) => ({ ...f, userId })),
      skipDuplicates: true,
    });
    return count;
  }

  /** "Sí, es este pago": the payment is paid with the movement (one paid by hand only takes it). */
  async accept(userId: string, id: string): Promise<boolean> {
    const suggestion = await this.pending(userId, id);
    await this.recurring.markOccurrencePaid(
      suggestion.occurrenceId,
      userId,
      suggestion.transactionId,
      OccurrenceMatchSource.bank,
    );
    await this.prisma.$transaction([
      this.prisma.recurringMatchSuggestion.update({
        where: { id },
        data: { status: RecurringMatchStatus.accepted },
      }),
      // The same payment or movement can't be another's any more.
      this.prisma.recurringMatchSuggestion.updateMany({
        where: {
          id: { not: id },
          status: RecurringMatchStatus.pending,
          OR: [
            { occurrenceId: suggestion.occurrenceId },
            { transactionId: suggestion.transactionId },
          ],
        },
        data: { status: RecurringMatchStatus.dismissed },
      }),
    ]);
    return true;
  }

  /** "No es este pago". */
  async dismiss(userId: string, id: string): Promise<boolean> {
    await this.pending(userId, id);
    await this.prisma.recurringMatchSuggestion.update({
      where: { id },
      data: { status: RecurringMatchStatus.dismissed },
    });
    return true;
  }

  private async pending(userId: string, id: string) {
    const suggestion = await this.prisma.recurringMatchSuggestion.findFirst({
      where: { id, userId },
    });
    if (!suggestion) throw new NotFoundError('Match suggestion not found');
    if (suggestion.status !== RecurringMatchStatus.pending) {
      throw new ConflictError('This match was already answered');
    }
    return suggestion;
  }
}
