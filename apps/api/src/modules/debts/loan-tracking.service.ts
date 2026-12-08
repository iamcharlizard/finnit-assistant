import { Injectable, Logger } from '@nestjs/common';
import {
  AiFeatureKey,
  OccurrenceMatchSource,
  OccurrenceStatus,
  TransactionType,
} from '@finnit/database';
import { PrismaService } from '../../services/prisma.service';
import {
  ConflictError,
  NotFoundError,
  LinkConflictError,
} from '../../common/exceptions/graphql-error.exception';
import { AiModelsService } from '../ai/ai-models.service';
import { JsonSchema } from '../ai/providers/ai-provider';
import { RecurringExpensesService } from '../recurring-expenses/recurring-expenses.service';
import { normalizeMerchant } from '../recurring-expenses/suggestions/detect';
import { addDays, toDateOnly } from '../recurring-expenses/schedule.util';
import { loanSchedule } from '@finnit/rules/loan-schedule';
import { Debt, LoanPaymentCandidate, LoanScheduleItem } from './dto/debt.dto';
import { DEBT_INCLUDE, DebtsService } from './debts.service';
import {
  MATCH_DATE_WINDOW_DAYS,
  matchLoanPayments,
  movementKey,
  PaymentMatch,
} from './payment-matching';

/** Open payments older than this are not reconciled any more. */
const CANDIDATE_LOOKBACK_DAYS = 45;
/** Future payments beyond this may already be paid ahead of time. */
const CANDIDATE_AHEAD_DAYS = 10;
const AI_TIMEOUT_MS = 15_000;

const AI_PROMPT = `A Mexican user pays a loan; several bank movements could be one scheduled payment of it. Pick the movement that most likely pays the loan, judging by its text (lender names, references, "PAGO", "ABONO", SPEI to the lender). Answer "none" when none looks like it.`;

const AI_SCHEMA: JsonSchema = {
  type: 'object',
  additionalProperties: false,
  properties: { ref: { type: 'string' } },
  required: ['ref'],
};

/**
 * What a loan's payments look like over time and which bank movements pay
 * it: the full schedule (paid, open and projected payments) and the
 * movements proposed for its open payments.
 */
@Injectable()
export class LoanTrackingService {
  private readonly logger = new Logger(LoanTrackingService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly debts: DebtsService,
    private readonly recurring: RecurringExpensesService,
    private readonly aiModels: AiModelsService,
  ) {}

  /**
   * Every payment of the loan by date: the scheduled payments already
   * generated (paid, missed, open), then the projected ones until what is
   * owed is covered. Historical payments without a schedule are listed too.
   */
  async schedule(userId: string, debtId: string): Promise<LoanScheduleItem[]> {
    const debt = await this.prisma.debt.findFirst({
      where: { id: debtId, userId },
      include: {
        ...DEBT_INCLUDE,
        recurringExpense: {
          include: { occurrences: { orderBy: { dueDate: 'asc' } } },
        },
      },
    });
    if (!debt) throw new NotFoundError('Debt not found');
    return loanSchedule(debt);
  }

  /**
   * Bank movements that look like the loan's open payments (amount and date
   * fit; the lender's name or earlier payments from the same merchant make
   * it stronger). Ties between movements that only fit by amount are
   * settled by the AI when one is available. Nothing is linked until the
   * user confirms.
   */
  async paymentCandidates(
    userId: string,
    debtId: string,
  ): Promise<LoanPaymentCandidate[]> {
    const debt = await this.prisma.debt.findFirst({
      where: { id: debtId, userId },
      include: { recurringExpense: true },
    });
    if (!debt) throw new NotFoundError('Debt not found');
    const expense = debt.recurringExpense;
    if (!expense || !expense.active) return [];

    const today = toDateOnly(new Date());
    const open = await this.prisma.recurringOccurrence.findMany({
      where: {
        recurringExpenseId: expense.id,
        status: { in: [OccurrenceStatus.upcoming, OccurrenceStatus.missed] },
        dueDate: {
          gte: addDays(today, -CANDIDATE_LOOKBACK_DAYS),
          lte: addDays(today, CANDIDATE_AHEAD_DAYS),
        },
      },
    });
    if (open.length === 0) return [];

    const dueTimes = open.map((o) => o.dueDate.getTime());
    const [movements, paid] = await Promise.all([
      this.prisma.transaction.findMany({
        where: {
          userId,
          type: TransactionType.expense,
          isPending: false,
          cancelledAt: null,
          txnDate: {
            gte: addDays(
              new Date(Math.min(...dueTimes)),
              -MATCH_DATE_WINDOW_DAYS,
            ),
            lte: addDays(
              new Date(Math.max(...dueTimes)),
              MATCH_DATE_WINDOW_DAYS,
            ),
          },
          debtPayments: { none: {} },
          recurringPayment: { is: null },
          transferFrom: { is: null },
          transferTo: { is: null },
        },
        include: { account: { select: { name: true } } },
      }),
      this.prisma.recurringOccurrence.findMany({
        where: {
          recurringExpenseId: expense.id,
          status: OccurrenceStatus.paid,
          transactionId: { not: null },
        },
        select: {
          transaction: { select: { merchantName: true, description: true } },
        },
        orderBy: { dueDate: 'desc' },
        take: 12,
      }),
    ]);

    const textOf = (t: {
      merchantName: string | null;
      description: string | null;
    }) => t.merchantName || t.description || '';
    const knownKeys = new Set(
      paid
        .map((p) => (p.transaction ? movementKey(textOf(p.transaction)) : ''))
        .filter(Boolean),
    );
    const movementById = new Map(movements.map((m) => [m.id, m]));
    const occurrenceById = new Map(open.map((o) => [o.id, o]));

    let matches = matchLoanPayments(
      open.map((o) => ({
        id: o.id,
        dueDate: o.dueDate,
        expectedAmount: Number(o.expectedAmount),
      })),
      movements.map((m) => ({
        id: m.id,
        date: m.txnDate,
        amount: Number(m.amount),
        text: textOf(m),
      })),
      {
        variable: expense.isVariableAmount,
        names: [expense.merchantPattern, debt.lenderName, debt.name],
        knownKeys,
      },
    );
    matches = await this.settleTies(
      matches,
      debt.lenderName ?? debt.name,
      (id) => {
        const m = movementById.get(id)!;
        return { text: textOf(m), amount: Number(m.amount), date: m.txnDate };
      },
    );

    return matches.map((match) => {
      const occurrence = occurrenceById.get(match.occurrenceId)!;
      const movement = movementById.get(match.transactionId)!;
      return {
        occurrenceId: occurrence.id,
        dueDate: occurrence.dueDate,
        expectedAmount: Number(occurrence.expectedAmount),
        transactionId: movement.id,
        date: movement.txnDate,
        amount: Number(movement.amount),
        description: textOf(movement),
        accountName: movement.account.name,
        reason: match.reason,
        score: match.score,
      };
    });
  }

  /**
   * Links a movement to an open payment of the loan (the debt payment comes
   * with it). The first time, the movement's merchant becomes the loan's
   * pattern, so later bank syncs reconcile its payments on their own.
   */
  async confirmPayment(
    userId: string,
    occurrenceId: string,
    transactionId: string,
  ): Promise<Debt> {
    const occurrence = await this.prisma.recurringOccurrence.findFirst({
      where: { id: occurrenceId, recurringExpense: { userId } },
      include: { recurringExpense: true },
    });
    const expense = occurrence?.recurringExpense;
    if (!occurrence || !expense?.debtId) {
      throw new NotFoundError('Scheduled loan payment not found');
    }
    if (occurrence.status === OccurrenceStatus.paid) {
      throw new ConflictError('This payment is already marked as paid');
    }
    const transaction = await this.prisma.transaction.findFirst({
      where: { id: transactionId, userId },
      include: {
        debtPayments: { select: { id: true } },
        recurringPayment: { select: { id: true } },
      },
    });
    if (!transaction) throw new NotFoundError('Transaction not found');
    if (transaction.debtPayments.length > 0 || transaction.recurringPayment) {
      throw new LinkConflictError(
        'movementAlreadyLinked',
        'This movement already pays something else',
      );
    }

    const pattern = normalizeMerchant(
      transaction.merchantName || transaction.description || '',
    );
    await this.prisma.$transaction(async (tx) => {
      await this.recurring.markPaidInTransaction(
        tx,
        occurrence.id,
        transaction.id,
        OccurrenceMatchSource.manual,
      );
      if (!expense.merchantPattern && pattern) {
        await tx.recurringExpense.update({
          where: { id: expense.id },
          data: { merchantPattern: pattern },
        });
      }
    });
    return this.debts.findById(expense.debtId, userId);
  }

  /** Asks the AI to pick among tied movements; keeps the rules' pick otherwise. */
  private async settleTies(
    matches: PaymentMatch[],
    lender: string,
    movement: (id: string) => { text: string; amount: number; date: Date },
  ): Promise<PaymentMatch[]> {
    const settled: PaymentMatch[] = [];
    for (const match of matches) {
      if (!match.ambiguous) {
        settled.push(match);
        continue;
      }
      const ids = [match.transactionId, ...match.alternatives];
      const pick = await this.askAi(lender, ids.map(movement));
      if (pick === null) {
        settled.push(match);
      } else if (pick >= 0) {
        settled.push({ ...match, transactionId: ids[pick], reason: 'ai' });
      }
      // pick === -1: the AI says none of them pays the loan.
    }
    // A movement the AI picked may be another payment's pick too.
    const used = new Set<string>();
    return settled.filter(
      (m) => !used.has(m.transactionId) && used.add(m.transactionId),
    );
  }

  /** Index of the chosen movement, -1 for "none", null without an answer. */
  private async askAi(
    lender: string,
    candidates: { text: string; amount: number; date: Date }[],
  ): Promise<number | null> {
    let timer: NodeJS.Timeout | undefined;
    try {
      const timeout = new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error('timed out')), AI_TIMEOUT_MS);
      });
      const { data } = await Promise.race([
        this.aiModels.extractFromText(
          {
            prompt: AI_PROMPT,
            text: JSON.stringify({
              lender,
              movements: candidates.map((c, i) => ({
                ref: `m${i + 1}`,
                text: c.text,
                amount: c.amount,
                date: c.date.toISOString().slice(0, 10),
              })),
            }),
            schema: AI_SCHEMA,
            schemaName: 'pick_loan_payment',
            timeoutMs: AI_TIMEOUT_MS,
          },
          { feature: AiFeatureKey.recurring_classification },
        ),
        timeout,
      ]);
      const ref = (data as { ref?: unknown } | null)?.ref;
      if (ref === 'none') return -1;
      const match =
        typeof ref === 'string' ? /^m(\d+)$/.exec(ref.trim()) : null;
      const index = match ? Number(match[1]) - 1 : -1;
      return index >= 0 && index < candidates.length ? index : null;
    } catch (error) {
      this.logger.warn(
        `Loan payment tie not settled by AI: ${(error as Error).message}`,
      );
      return null;
    } finally {
      clearTimeout(timer);
    }
  }
}

export { withBreakdown } from '@finnit/rules/loan-schedule';
