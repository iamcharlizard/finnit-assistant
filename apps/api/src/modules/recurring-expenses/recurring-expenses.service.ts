import { Injectable } from '@nestjs/common';
import {
  LoanType,
  NotificationType,
  OccurrenceMatchSource,
  OccurrenceStatus,
  Prisma,
  RecurringExpenseKind,
  RecurringMatchStatus,
  RecurringTrackingMode,
  type RecurringExpense as RecurringExpenseRow,
  type RecurringMatchSuggestion as RecurringMatchSuggestionRow,
  type RecurringOccurrence as RecurringOccurrenceRow,
} from '@finnit/database';
import { PrismaService } from '../../services/prisma.service';
import {
  ConflictError,
  NotFoundError,
  ValidationError,
  LenderReopenRequiredError,
  LinkConflictError,
} from '../../common/exceptions/graphql-error.exception';
import { PaginationUtil } from '../../common/utils/pagination.util';
import {
  claimClientId,
  clientStamp,
  withClientId,
} from '../../common/sync/versioning';
import {
  CreateRecurringExpenseInput,
  RecurringExpense,
  RecurringExpenseConnection,
  RecurringExpensesArgs,
  RecurringExpensesSummary,
  RecurringMatch,
  RecurringOccurrence,
  UpcomingPayment,
  UpcomingPaymentsArgs,
  UpdateRecurringExpenseInput,
} from './dto/recurring-expense.dto';
import {
  addDays,
  dueDatesBetween,
  monthlyEquivalent,
  nextDueDate,
  toDateOnly,
} from './schedule.util';
import {
  deriveLoanOccurrences,
  ensureDebtInstallments,
  financedCharges,
  isScheduledByCharges,
  syncDebtStatus,
} from '../debts/debt-ledger';
import {
  loanDueDatesBetween,
  purchaseFinancingSchedule,
} from '../debts/loan-math';
import {
  debtPaymentCategoryKey,
  defaultCategoryId,
} from '../auth/default-categories';

// Occurrences are kept from this many days back, so last month's card
// statement can still be reconciled against them.
export const OCCURRENCE_LOOKBACK_DAYS = 62;
export const OCCURRENCE_HORIZON_DAYS = 60;
// A manual occurrence becomes `missed` this many days after its due date.
export const MISSED_GRACE_DAYS = 3;
// Manual and reminder expenses are notified this many days ahead.
export const REMINDER_DAYS_AHEAD = 3;
const MAX_UPCOMING_RANGE_DAYS = 400;

/** A past payment recorded when the expense is created. */
export interface PaidHistoryItem {
  /** Null for a loan payment made before the loan was registered. */
  transactionId: string | null;
  dueDate: Date;
  amount: number;
  matchedBy: OccurrenceMatchSource;
}

/**
 * Card purchases in installments are recurring expenses underneath (each
 * installment is an occurrence) but live in the card's "Pagos a meses":
 * the recurring screen leaves them out.
 */
const NOT_CARD_INSTALLMENTS = {
  NOT: { debt: { is: { loanType: LoanType.card_installments } } },
} satisfies Prisma.RecurringExpenseWhereInput;

@Injectable()
export class RecurringExpensesService {
  constructor(private readonly prisma: PrismaService) {}

  async create(
    userId: string,
    input: CreateRecurringExpenseInput,
    sync: { id?: string; clientWrittenAt?: Date } = {},
  ): Promise<RecurringExpense> {
    // A device sends the same create again after a dropped answer.
    if (
      (await claimClientId(
        this.prisma,
        'RecurringExpense',
        sync.id,
        userId,
      )) === 'exists'
    ) {
      return this.findById(sync.id!, userId);
    }
    const data = {
      ...(await this.prepareCreate(userId, input)),
      ...withClientId(sync.id),
      ...clientStamp(sync.clientWrittenAt),
    };
    try {
      const expense = await this.prisma.recurringExpense.create({ data });
      await this.syncOccurrences(expense);
      return this.mapExpense(expense);
    } catch (error) {
      this.rethrowUniqueViolation(error);
      throw error;
    }
  }

  /**
   * Creates an expense together with its past payments (e.g. an accepted
   * suggestion): the paid occurrences and `afterCreate` run in the same DB
   * transaction. Scheduled occurrences are generated only from `syncFrom`
   * on, so they don't duplicate the payments already recorded.
   */
  async createWithHistory(
    userId: string,
    input: CreateRecurringExpenseInput,
    history: PaidHistoryItem[],
    options: {
      syncFrom?: Date;
      afterCreate?: (
        tx: Prisma.TransactionClient,
        expense: RecurringExpenseRow,
      ) => Promise<void>;
    } = {},
  ): Promise<RecurringExpense> {
    const data = await this.prepareCreate(userId, input);
    const paidAt = new Date();
    try {
      const expense = await this.prisma.$transaction(async (tx) => {
        const created = await tx.recurringExpense.create({ data });
        if (history.length > 0) {
          await tx.recurringOccurrence.createMany({
            data: history.map((item) => ({
              recurringExpenseId: created.id,
              dueDate: toDateOnly(item.dueDate),
              expectedAmount: item.amount,
              status: OccurrenceStatus.paid,
              paidAt,
              matchedBy: item.matchedBy,
              transactionId: item.transactionId,
            })),
          });
        }
        await options.afterCreate?.(tx, created);
        return created;
      });
      const from =
        options.syncFrom ?? addDays(this.today(), -OCCURRENCE_LOOKBACK_DAYS);
      await this.syncOccurrences(
        expense,
        from,
        addDays(this.today(), OCCURRENCE_HORIZON_DAYS),
      );
      return this.mapExpense(expense);
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2002' &&
        JSON.stringify(error.meta ?? {}).includes('transactionId')
      ) {
        throw new LinkConflictError(
          'movementAlreadyLinked',
          'One of these movements already pays another recurring expense',
        );
      }
      this.rethrowUniqueViolation(error);
      throw error;
    }
  }

  /** Validates a new expense and returns the row to insert. */
  private async prepareCreate(
    userId: string,
    input: CreateRecurringExpenseInput,
  ): Promise<Prisma.RecurringExpenseUncheckedCreateInput> {
    const startDate = toDateOnly(new Date(input.startDate));
    const endDate = input.endDate ? toDateOnly(new Date(input.endDate)) : null;
    const interval = input.interval ?? 1;

    this.validateRule({
      amount: input.amount,
      interval,
      startDate,
      endDate,
      kind: input.kind,
      installmentsTotal: input.installmentsTotal ?? null,
      installmentsPaid: input.installmentsPaid ?? 0,
    });
    await this.validateReferences(userId, input);

    const next = nextDueDate(
      { frequency: input.frequency, interval, startDate, endDate },
      this.today(),
    );

    return {
      userId,
      name: input.name.trim(),
      kind: input.kind,
      trackingMode: input.trackingMode,
      frequency: input.frequency,
      interval,
      startDate,
      endDate,
      amount: input.amount,
      isVariableAmount: input.isVariableAmount ?? false,
      currency: (input.currency ?? 'MXN').toUpperCase(),
      ...originalPrice(input),
      accountId: input.accountId,
      categoryId: input.categoryId ?? (await this.debtCategoryId(input)),
      debtId: input.debtId,
      merchantPattern: this.normalizePattern(input.merchantPattern),
      installmentsTotal: input.installmentsTotal,
      installmentsPaid: input.installmentsPaid ?? 0,
      notes: input.notes,
      nextDueDate: next,
    };
  }

  async findMany(
    userId: string,
    args: RecurringExpensesArgs,
  ): Promise<RecurringExpenseConnection> {
    const where: Prisma.RecurringExpenseWhereInput = {
      userId,
      active: args.active ?? true,
      ...(args.kind && { kind: args.kind }),
      ...(args.trackingMode && { trackingMode: args.trackingMode }),
      ...(args.accountId && { accountId: args.accountId }),
      ...(args.excludeCardInstallments && NOT_CARD_INSTALLMENTS),
    };
    const first = args.first ?? 20;

    const [rows, totalCount] = await Promise.all([
      this.prisma.recurringExpense.findMany({
        where,
        // `id` breaks ties so the cursor order is stable.
        orderBy: [{ name: 'asc' }, { id: 'asc' }],
        take: first,
        ...(args.after && {
          cursor: { id: PaginationUtil.decodeCursor(args.after) },
          skip: 1,
        }),
      }),
      this.prisma.recurringExpense.count({ where }),
    ]);

    return PaginationUtil.createConnection(
      rows.map((row) => this.mapExpense(row)),
      { first, after: args.after },
      totalCount,
      (expense) => PaginationUtil.encodeCursor(expense.id),
    );
  }

  async findById(id: string, userId: string): Promise<RecurringExpense> {
    return this.mapExpense(await this.getOwned(id, userId));
  }

  async update(
    id: string,
    userId: string,
    input: UpdateRecurringExpenseInput,
  ): Promise<RecurringExpense> {
    const current = await this.getOwned(id, userId);

    const startDate = input.startDate
      ? toDateOnly(new Date(input.startDate))
      : current.startDate;
    const endDate =
      input.endDate !== undefined
        ? input.endDate && toDateOnly(new Date(input.endDate))
        : current.endDate;
    const frequency = input.frequency ?? current.frequency;
    const interval = input.interval ?? current.interval;
    const kind = input.kind ?? current.kind;

    this.validateRule({
      amount: input.amount ?? Number(current.amount),
      interval,
      startDate,
      endDate,
      kind,
      installmentsTotal: input.installmentsTotal ?? current.installmentsTotal,
      installmentsPaid: input.installmentsPaid ?? current.installmentsPaid,
    });
    await this.validateReferences(userId, input, id);

    const scheduleChanged =
      input.frequency !== undefined ||
      input.interval !== undefined ||
      input.startDate !== undefined ||
      input.endDate !== undefined ||
      (input.trackingMode !== undefined &&
        input.trackingMode !== current.trackingMode);

    try {
      const expense = await this.prisma.$transaction(async (tx) => {
        if (scheduleChanged) {
          // Unpaid occurrences (past ones still waiting for a statement too)
          // follow the old schedule: drop them and regenerate below. Paid,
          // skipped and missed ones are history and stay.
          await tx.recurringOccurrence.deleteMany({
            where: {
              recurringExpenseId: id,
              status: OccurrenceStatus.upcoming,
            },
          });
        }
        return tx.recurringExpense.update({
          where: { id },
          data: {
            name: input.name?.trim(),
            kind: input.kind,
            trackingMode: input.trackingMode,
            frequency: input.frequency,
            interval: input.interval,
            startDate,
            endDate,
            amount: input.amount,
            isVariableAmount: input.isVariableAmount,
            ...originalPrice(input, current),
            accountId: input.accountId,
            categoryId: input.categoryId,
            debtId: input.debtId,
            merchantPattern:
              input.merchantPattern !== undefined
                ? this.normalizePattern(input.merchantPattern)
                : undefined,
            installmentsTotal: input.installmentsTotal,
            installmentsPaid: input.installmentsPaid,
            active: input.active,
            notes: input.notes,
            nextDueDate: nextDueDate(
              { frequency, interval, startDate, endDate },
              this.today(),
            ),
          },
        });
      });

      // Pending occurrences keep the amount expected when they were generated.
      if (input.amount !== undefined) {
        await this.prisma.recurringOccurrence.updateMany({
          where: {
            recurringExpenseId: id,
            status: OccurrenceStatus.upcoming,
            dueDate: { gte: this.today() },
          },
          data: { expectedAmount: input.amount },
        });
      }

      await this.syncOccurrences(expense);
      return this.mapExpense(expense);
    } catch (error) {
      this.rethrowUniqueViolation(error);
      throw error;
    }
  }

  async delete(id: string, userId: string): Promise<boolean> {
    await this.getOwned(id, userId);
    // Occurrences cascade; their transactions are kept.
    await this.prisma.recurringExpense.delete({ where: { id } });
    return true;
  }

  async occurrences(
    recurringExpenseId: string,
    userId: string,
    from?: Date,
    to?: Date,
  ): Promise<RecurringOccurrence[]> {
    await this.getOwned(recurringExpenseId, userId);
    const rows = await this.prisma.recurringOccurrence.findMany({
      where: {
        recurringExpenseId,
        dueDate: {
          ...(from && { gte: toDateOnly(new Date(from)) }),
          ...(to && { lte: toDateOnly(new Date(to)) }),
        },
      },
      orderBy: { dueDate: 'desc' },
      include: { transaction: { select: { amount: true } } },
    });
    return rows.map((row) => ({
      ...this.mapOccurrence(row),
      chargedAmount: row.transaction
        ? Number(row.transaction.amount)
        : undefined,
    }));
  }

  /** Due payments in a date range, including reminder-only expenses. */
  async upcomingPayments(
    userId: string,
    args: UpcomingPaymentsArgs,
  ): Promise<UpcomingPayment[]> {
    const from = toDateOnly(new Date(args.from));
    const to = toDateOnly(new Date(args.to));
    if (to < from) {
      throw new ValidationError('`to` must be on or after `from`');
    }
    if (to.getTime() - from.getTime() > MAX_UPCOMING_RANGE_DAYS * 86_400_000) {
      throw new ValidationError(
        `The range cannot exceed ${MAX_UPCOMING_RANGE_DAYS} days`,
      );
    }

    const expenses = await this.prisma.recurringExpense.findMany({
      where: {
        userId,
        active: true,
        ...(args.accountId && { accountId: args.accountId }),
        ...(args.excludeCardInstallments && NOT_CARD_INSTALLMENTS),
      },
    });
    const byId = new Map(expenses.map((e) => [e.id, this.mapExpense(e)]));
    const tracked = expenses.filter(
      (e) => e.trackingMode !== RecurringTrackingMode.reminder,
    );

    // Occurrences are normally generated by the daily job; make sure the
    // requested range exists so this query never misses one.
    await Promise.all(
      tracked.map((expense) => this.syncOccurrences(expense, from, to)),
    );

    const occurrences = await this.prisma.recurringOccurrence.findMany({
      where: {
        recurringExpenseId: { in: tracked.map((e) => e.id) },
        dueDate: { gte: from, lte: to },
      },
      include: {
        // A synced movement that may pay it, waiting for the user.
        matchSuggestions: {
          where: { status: RecurringMatchStatus.pending },
          include: { transaction: true },
          take: 1,
        },
      },
    });

    const payments: UpcomingPayment[] = occurrences.map((occurrence) => ({
      occurrenceId: occurrence.id,
      recurringExpense: byId.get(occurrence.recurringExpenseId)!,
      dueDate: occurrence.dueDate,
      expectedAmount: Number(occurrence.expectedAmount),
      paidAmount: Number(occurrence.paidAmount),
      status: occurrence.status,
      transactionId: occurrence.transactionId ?? undefined,
      paidAt: occurrence.paidAt ?? undefined,
      matchedBy: occurrence.matchedBy ?? undefined,
      matchSuggestion: this.matchOf(occurrence),
    }));

    for (const expense of expenses) {
      if (expense.trackingMode !== RecurringTrackingMode.reminder) continue;
      for (const dueDate of dueDatesBetween(expense, from, to)) {
        payments.push({
          recurringExpense: byId.get(expense.id)!,
          dueDate,
          expectedAmount: Number(expense.amount),
        });
      }
    }

    return payments.sort(
      (a, b) =>
        a.dueDate.getTime() - b.dueDate.getTime() ||
        a.recurringExpense.name.localeCompare(b.recurringExpense.name),
    );
  }

  async summary(
    userId: string,
    {
      excludeCardInstallments = false,
    }: { excludeCardInstallments?: boolean } = {},
  ): Promise<RecurringExpensesSummary> {
    const expenses = await this.prisma.recurringExpense.findMany({
      where: {
        userId,
        active: true,
        ...(excludeCardInstallments && NOT_CARD_INSTALLMENTS),
      },
      include: { account: { select: { name: true } } },
    });

    const totals = new Map<string, number>();
    const byKind = new Map<
      string,
      {
        kind: RecurringExpenseKind;
        currency: string;
        count: number;
        monthlyCost: number;
      }
    >();
    const byAccount = new Map<
      string,
      {
        accountId?: string;
        accountName?: string;
        currency: string;
        count: number;
        monthlyCost: number;
      }
    >();

    for (const expense of expenses) {
      const cost = monthlyEquivalent(
        Number(expense.amount),
        expense.frequency,
        expense.interval,
      );
      const currency = expense.currency;
      totals.set(currency, (totals.get(currency) ?? 0) + cost);

      const kindKey = `${expense.kind}:${currency}`;
      const kindTotal = byKind.get(kindKey) ?? {
        kind: expense.kind,
        currency,
        count: 0,
        monthlyCost: 0,
      };
      kindTotal.count += 1;
      kindTotal.monthlyCost += cost;
      byKind.set(kindKey, kindTotal);

      const accountKey = `${expense.accountId ?? 'none'}:${currency}`;
      const accountTotal = byAccount.get(accountKey) ?? {
        accountId: expense.accountId ?? undefined,
        accountName: expense.account?.name,
        currency,
        count: 0,
        monthlyCost: 0,
      };
      accountTotal.count += 1;
      accountTotal.monthlyCost += cost;
      byAccount.set(accountKey, accountTotal);
    }

    const round = (value: number) => Math.round(value * 100) / 100;
    const byCost = (a: { monthlyCost: number }, b: { monthlyCost: number }) =>
      b.monthlyCost - a.monthlyCost;

    return {
      totals: [...totals].map(([currency, monthlyCost]) => ({
        currency,
        monthlyCost: round(monthlyCost),
      })),
      byKind: [...byKind.values()]
        .map((t) => ({ ...t, monthlyCost: round(t.monthlyCost) }))
        .sort(byCost),
      byAccount: [...byAccount.values()]
        .map((t) => ({ ...t, monthlyCost: round(t.monthlyCost) }))
        .sort(byCost),
    };
  }

  async markOccurrencePaid(
    occurrenceId: string,
    userId: string,
    transactionId?: string,
    matchedBy: OccurrenceMatchSource = OccurrenceMatchSource.manual,
  ): Promise<RecurringOccurrence> {
    const occurrence = await this.getOwnedOccurrence(occurrenceId, userId);
    // Paid by hand earlier: it only takes the movement it was paid with.
    const attach =
      occurrence.status === OccurrenceStatus.paid &&
      !occurrence.transactionId &&
      !occurrence.recurringExpense.debtId &&
      Boolean(transactionId);
    if (occurrence.status === OccurrenceStatus.paid && !attach) {
      throw new ConflictError('This payment is already marked as paid');
    }

    if (occurrence.recurringExpense.debtId && !transactionId) {
      throw new ValidationError(
        'A loan payment needs the movement it was paid with',
      );
    }

    if (transactionId) {
      const transaction = await this.prisma.transaction.findFirst({
        where: { id: transactionId, userId },
        include: { recurringPayment: { select: { id: true } } },
      });
      if (!transaction) {
        throw new NotFoundError('Transaction not found');
      }
      if (transaction.recurringPayment) {
        throw new LinkConflictError(
          'movementAlreadyLinked',
          'This transaction already pays another recurring expense',
        );
      }
    }

    if (attach) {
      const row = await this.prisma.recurringOccurrence.update({
        where: { id: occurrence.id },
        data: { transactionId, matchedBy },
      });
      return this.mapOccurrence(row);
    }
    const updated = await this.prisma.$transaction((tx) =>
      this.applyPayment(tx, occurrence, transactionId ?? null, matchedBy),
    );
    return this.mapOccurrence(updated);
  }

  /**
   * Marks an occurrence paid inside the caller's transaction (used by
   * statement and bank reconciliation). Returns false when it was already
   * paid or the occurrence belongs to a reminder-only expense.
   */
  async markPaidInTransaction(
    tx: Prisma.TransactionClient,
    occurrenceId: string,
    transactionId: string | null,
    matchedBy: OccurrenceMatchSource,
  ): Promise<boolean> {
    const occurrence = await tx.recurringOccurrence.findUnique({
      where: { id: occurrenceId },
      include: { recurringExpense: true },
    });
    if (
      !occurrence ||
      occurrence.recurringExpense.trackingMode ===
        RecurringTrackingMode.reminder
    ) {
      return false;
    }
    if (occurrence.status === OccurrenceStatus.paid) {
      // Paid by hand without its movement: the bank's charge is it.
      if (
        occurrence.transactionId ||
        !transactionId ||
        occurrence.recurringExpense.debtId
      ) {
        return false;
      }
      await tx.recurringOccurrence.update({
        where: { id: occurrence.id },
        data: { transactionId, matchedBy },
      });
      return true;
    }
    await this.applyPayment(tx, occurrence, transactionId, matchedBy);
    return true;
  }

  private async applyPayment(
    tx: Prisma.TransactionClient,
    occurrence: RecurringOccurrenceRow & {
      recurringExpense: RecurringExpenseRow;
    },
    transactionId: string | null,
    matchedBy: OccurrenceMatchSource,
  ): Promise<RecurringOccurrenceRow> {
    const expense = occurrence.recurringExpense;
    const row = await tx.recurringOccurrence.update({
      where: { id: occurrence.id },
      data: {
        status: OccurrenceStatus.paid,
        paidAt: new Date(),
        matchedBy,
        transactionId,
      },
    });

    if (expense.debtId && transactionId) {
      await this.recordDebtPayment(
        tx,
        expense.debtId,
        transactionId,
        expense.categoryId,
      );
    }

    if (this.countsInstallments(expense)) {
      const installmentsPaid = expense.installmentsPaid + 1;
      const finished =
        expense.installmentsTotal !== null &&
        installmentsPaid >= expense.installmentsTotal;
      await tx.recurringExpense.update({
        where: { id: expense.id },
        data: { installmentsPaid, ...(finished && { active: false }) },
      });
      if (finished) {
        await tx.recurringOccurrence.deleteMany({
          where: {
            recurringExpenseId: expense.id,
            status: OccurrenceStatus.upcoming,
            dueDate: { gt: occurrence.dueDate },
          },
        });
      }
    }
    if (expense.debtId) await syncDebtStatus(tx, expense.debtId);
    return row;
  }

  /** The loan payment of a paid occurrence, unless that movement already pays it. */
  private async recordDebtPayment(
    tx: Prisma.TransactionClient,
    debtId: string,
    transactionId: string,
    categoryId: string | null,
  ) {
    const existing = await tx.debtPayment.findFirst({
      where: { transactionId },
      select: { id: true },
    });
    if (existing) return;
    const transaction = await tx.transaction.findUnique({
      where: { id: transactionId },
      select: {
        amount: true,
        txnDate: true,
        category: { select: { key: true } },
      },
    });
    if (!transaction) return;
    // A bank movement without a category takes the loan's (Loan Payments).
    if (
      categoryId &&
      (!transaction.category ||
        transaction.category.key === 'categories.uncategorized')
    ) {
      await tx.transaction.update({
        where: { id: transactionId },
        data: { categoryId },
      });
    }
    await tx.debtPayment.create({
      data: {
        debtId,
        transactionId,
        amount: transaction.amount,
        date: transaction.txnDate,
      },
    });
  }

  /** MSI plans and loans without a category get the Loans & Debts one. */
  private debtCategoryId(input: {
    kind: RecurringExpenseKind;
  }): Promise<string | undefined> | undefined {
    if (
      input.kind !== RecurringExpenseKind.installment &&
      input.kind !== RecurringExpenseKind.loan
    ) {
      return undefined;
    }
    return defaultCategoryId(this.prisma, debtPaymentCategoryKey(input.kind));
  }

  /** MSI plans and fixed-term loans count paid installments. */
  private countsInstallments(expense: RecurringExpenseRow): boolean {
    return (
      expense.kind === RecurringExpenseKind.installment ||
      (expense.kind === RecurringExpenseKind.loan &&
        expense.installmentsTotal !== null)
    );
  }

  async skipOccurrence(
    occurrenceId: string,
    userId: string,
  ): Promise<RecurringOccurrence> {
    const occurrence = await this.getOwnedOccurrence(occurrenceId, userId);
    if (occurrence.status === OccurrenceStatus.paid) {
      throw new ConflictError('Reopen the payment before skipping it');
    }
    const row = await this.prisma.recurringOccurrence.update({
      where: { id: occurrenceId },
      data: { status: OccurrenceStatus.skipped },
    });
    return this.mapOccurrence(row);
  }

  /** Undoes paid/skipped/missed: back to upcoming, unlinked from its transaction. */
  async reopenOccurrence(
    occurrenceId: string,
    userId: string,
    options: { allowLender?: boolean } = {},
  ): Promise<RecurringOccurrence> {
    const occurrence = await this.getOwnedOccurrence(occurrenceId, userId);
    const expense = occurrence.recurringExpense;
    // A personal loan's money on it moves to another payment instead.
    if (
      !options.allowLender &&
      expense.debtId &&
      (occurrence.status === OccurrenceStatus.paid ||
        Number(occurrence.paidAmount) > 0) &&
      (await this.prisma.debt.count({
        where: { id: expense.debtId, loanType: LoanType.personal },
      })) > 0
    ) {
      throw new LenderReopenRequiredError();
    }

    const row = await this.prisma.$transaction(async (tx) => {
      if (
        occurrence.status === OccurrenceStatus.paid &&
        expense.debtId &&
        occurrence.transactionId
      ) {
        await tx.debtPayment.deleteMany({
          where: {
            debtId: expense.debtId,
            transactionId: occurrence.transactionId,
          },
        });
      }
      if (
        occurrence.status === OccurrenceStatus.paid &&
        this.countsInstallments(expense) &&
        expense.installmentsPaid > 0
      ) {
        await tx.recurringExpense.update({
          where: { id: expense.id },
          data: {
            installmentsPaid: expense.installmentsPaid - 1,
            active: true,
          },
        });
      }
      // What split payments put here stays paid to the loan (it only
      // lowers the balance now, like a free payment).
      await tx.debtPaymentAllocation.deleteMany({ where: { occurrenceId } });
      const reopened = await tx.recurringOccurrence.update({
        where: { id: occurrenceId },
        data: {
          status: OccurrenceStatus.upcoming,
          paidAt: null,
          matchedBy: null,
          transactionId: null,
          paidAmount: 0,
        },
      });
      if (expense.debtId) await syncDebtStatus(tx, expense.debtId);
      return reopened;
    });
    return this.mapOccurrence(row);
  }

  /**
   * A loan's scheduled payment back to open inside the caller's transaction
   * (its allocations are the caller's: the money moves elsewhere), with
   * the installments it counted.
   */
  async reopenInTransaction(
    tx: Prisma.TransactionClient,
    occurrenceId: string,
  ): Promise<void> {
    const occurrence = await tx.recurringOccurrence.findUniqueOrThrow({
      where: { id: occurrenceId },
      include: { recurringExpense: true },
    });
    const expense = occurrence.recurringExpense;
    if (
      occurrence.status === OccurrenceStatus.paid &&
      this.countsInstallments(expense) &&
      expense.installmentsPaid > 0
    ) {
      await tx.recurringExpense.update({
        where: { id: expense.id },
        data: { installmentsPaid: expense.installmentsPaid - 1, active: true },
      });
    }
    await tx.recurringOccurrence.update({
      where: { id: occurrenceId },
      data: {
        status:
          occurrence.dueDate < this.today()
            ? OccurrenceStatus.missed
            : OccurrenceStatus.upcoming,
        paidAt: null,
        matchedBy: null,
        transactionId: null,
        paidAmount: 0,
      },
    });
  }

  /**
   * Creates the missing occurrences of a tracked expense in [from, to].
   * Idempotent: existing occurrences (any status) are left untouched.
   */
  async syncOccurrences(
    expense: RecurringExpenseRow,
    from: Date = addDays(this.today(), -OCCURRENCE_LOOKBACK_DAYS),
    to: Date = addDays(this.today(), OCCURRENCE_HORIZON_DAYS),
  ): Promise<number> {
    if (
      !expense.active ||
      expense.trackingMode === RecurringTrackingMode.reminder
    ) {
      return 0;
    }
    // A card purchase in installments stores every installment itself.
    if (
      expense.kind === RecurringExpenseKind.installment &&
      expense.debtId &&
      (await this.prisma.debt.count({
        where: { id: expense.debtId, loanType: LoanType.card_installments },
      })) > 0
    ) {
      return 0;
    }
    const amounts = await this.loanAmounts(this.prisma, expense);
    const moved = await this.movedDates(this.prisma, expense.id);
    // A loan scheduled by its charges: the dates its installments fall on.
    const dueDates = loanDueDatesBetween(expense, amounts, from, to).filter(
      (date) => !moved.has(date.getTime()),
    );
    if (dueDates.length === 0) return 0;

    const { count } = await this.prisma.recurringOccurrence.createMany({
      data: dueDates.map((dueDate) => ({
        recurringExpenseId: expense.id,
        dueDate,
        expectedAmount: amounts?.get(dueDate.getTime()) ?? expense.amount,
      })),
      skipDuplicates: true,
    });
    return count;
  }

  /** Schedule dates of payments the user moved to another day. */
  private async movedDates(
    client: Prisma.TransactionClient,
    expenseId: string,
  ): Promise<Set<number>> {
    const moved = await client.recurringOccurrence.findMany({
      where: { recurringExpenseId: expenseId, originalDueDate: { not: null } },
      select: { originalDueDate: true },
    });
    return new Set(
      (moved ?? []).flatMap((o) =>
        o.originalDueDate ? [o.originalDueDate.getTime()] : [],
      ),
    );
  }

  /**
   * Moves an open scheduled payment to another day (e.g. a Kueski
   * installment due on the 12th instead of the 15th). It keeps the date the
   * schedule gave it, so that date is not generated again and per-date
   * amounts still find it. It cannot land on another scheduled date or on
   * a day that already has a payment. Returns the expense's debt, if any.
   */
  async rescheduleOccurrence(
    userId: string,
    occurrenceId: string,
    day: Date,
  ): Promise<{ debtId: string | null }> {
    const occurrence = await this.prisma.recurringOccurrence.findFirst({
      where: { id: occurrenceId, recurringExpense: { userId } },
      include: { recurringExpense: true },
    });
    if (!occurrence) throw new NotFoundError('Scheduled payment not found');
    if (
      occurrence.status !== OccurrenceStatus.upcoming &&
      occurrence.status !== OccurrenceStatus.missed
    ) {
      throw new ValidationError('Only open payments can be moved');
    }
    const expense = occurrence.recurringExpense;
    const dueDate = toDateOnly(day);
    const original = occurrence.originalDueDate ?? occurrence.dueDate;
    if (dueDate.getTime() !== original.getTime()) {
      const taken = await this.prisma.recurringOccurrence.findFirst({
        where: {
          recurringExpenseId: expense.id,
          dueDate,
          id: { not: occurrence.id },
        },
        select: { id: true },
      });
      const scheduled = dueDatesBetween(expense, dueDate, dueDate).length > 0;
      if (taken || scheduled) {
        throw new ConflictError('There is already a payment on that date');
      }
    }

    await this.prisma.$transaction(async (tx) => {
      await tx.recurringOccurrence.update({
        where: { id: occurrence.id },
        data: {
          dueDate,
          originalDueDate:
            dueDate.getTime() === original.getTime() ? null : original,
          // A missed payment moved ahead is open again.
          ...(occurrence.status === OccurrenceStatus.missed &&
            dueDate >= this.today() && { status: OccurrenceStatus.upcoming }),
        },
      });
      await this.refreshNextDueDate(tx, expense.id);
    });
    return { debtId: expense.debtId };
  }

  /** nextDueDate = the earliest open payment from today on, if generated. */
  private async refreshNextDueDate(
    tx: Prisma.TransactionClient,
    expenseId: string,
  ) {
    const next = await tx.recurringOccurrence.findFirst({
      where: {
        recurringExpenseId: expenseId,
        status: OccurrenceStatus.upcoming,
        dueDate: { gte: this.today() },
      },
      orderBy: { dueDate: 'asc' },
    });
    if (next) {
      await tx.recurringExpense.update({
        where: { id: expenseId },
        data: { nextDueDate: next.dueDate },
      });
    }
  }

  /**
   * Purchase-financing loans (Kueski, Didi) and personal loans paid in
   * installments owe a different amount on each due date: the sum of the
   * installments of every charge. Null for any other expense, which owes
   * `amount` every time.
   */
  private async loanAmounts(
    client: Prisma.TransactionClient,
    expense: RecurringExpenseRow,
  ): Promise<Map<number, number> | null> {
    if (!expense.debtId) return null;
    const debt = await client.debt.findUnique({
      where: { id: expense.debtId },
      include: { charges: { include: { schedule: true } } },
    });
    if (!debt || !isScheduledByCharges(debt)) return null;
    const schedule = purchaseFinancingSchedule(expense, financedCharges(debt));
    return new Map(schedule.map((s) => [s.dueDate.getTime(), s.amount]));
  }

  /**
   * After a purchase is added to (or removed from) a purchase-financing loan:
   * reprices its open occurrences, drops the ones nothing is due on, and
   * creates the new due dates within the usual window.
   */
  async resyncLoanOccurrences(tx: Prisma.TransactionClient, debtId: string) {
    const expense = await tx.recurringExpense.findUnique({
      where: { debtId },
    });
    if (!expense) return;
    // Every charge's installments stored (and on the loan's current dates).
    await ensureDebtInstallments(tx, debtId);
    const amounts = await this.loanAmounts(tx, expense);
    if (!amounts) return;

    const open = await tx.recurringOccurrence.findMany({
      where: {
        recurringExpenseId: expense.id,
        OR: [
          { status: OccurrenceStatus.upcoming },
          // Overdue with nothing on it: it goes too when its date does.
          {
            status: OccurrenceStatus.missed,
            transactionId: null,
            paidAmount: 0,
          },
        ],
      },
    });
    for (const occurrence of open) {
      const amount = amounts.get(
        (occurrence.originalDueDate ?? occurrence.dueDate).getTime(),
      );
      if (amount === undefined) {
        await tx.recurringOccurrence.delete({ where: { id: occurrence.id } });
      } else if (amount !== Number(occurrence.expectedAmount)) {
        await tx.recurringOccurrence.update({
          where: { id: occurrence.id },
          data: { expectedAmount: amount },
        });
      }
    }

    const today = this.today();
    const moved = await this.movedDates(tx, expense.id);
    const window = loanDueDatesBetween(
      expense,
      amounts,
      addDays(today, -OCCURRENCE_LOOKBACK_DAYS),
      addDays(today, OCCURRENCE_HORIZON_DAYS),
    ).filter((date) => !moved.has(date.getTime()));
    if (window.length > 0) {
      await tx.recurringOccurrence.createMany({
        data: window.map((dueDate) => ({
          recurringExpenseId: expense.id,
          dueDate,
          expectedAmount: amounts.get(dueDate.getTime())!,
        })),
        skipDuplicates: true,
      });
    }

    const next = [...amounts.keys()].find((time) => time >= today.getTime());
    await tx.recurringExpense.update({
      where: { id: expense.id },
      data: {
        nextDueDate: next === undefined ? null : new Date(next),
        ...(next !== undefined && { amount: amounts.get(next) }),
      },
    });
    // A moved payment may come before the schedule's next date.
    await this.refreshNextDueDate(tx, expense.id);
    // A personal loan's scheduled payments follow their installments.
    await deriveLoanOccurrences(tx, debtId);
  }

  /**
   * Daily maintenance for every active expense: generate occurrences, mark
   * overdue manual payments as missed, refresh nextDueDate and create
   * reminder notifications.
   */
  async runDailyMaintenance(): Promise<{
    generated: number;
    missed: number;
    notified: number;
  }> {
    const today = this.today();
    // A user who asked to delete the account is left alone (no reminders);
    // signing in again cancels it and the next run catches up.
    const expenses = await this.prisma.recurringExpense.findMany({
      where: { active: true, user: { deletionRequestedAt: null } },
    });

    let generated = 0;
    for (const expense of expenses) {
      generated += await this.syncOccurrences(expense);
      // A loan scheduled by its charges: its next installment date.
      const amounts = await this.loanAmounts(this.prisma, expense);
      const next = amounts
        ? (() => {
            const time = [...amounts.keys()]
              .sort((a, b) => a - b)
              .find((t) => t >= today.getTime());
            return time === undefined ? null : new Date(time);
          })()
        : nextDueDate(expense, today);
      if (next?.getTime() !== expense.nextDueDate?.getTime()) {
        await this.prisma.recurringExpense.update({
          where: { id: expense.id },
          data: { nextDueDate: next },
        });
      }
    }

    // Automatic payments stay `upcoming` until a statement or bank movement
    // proves them; only manual ones can be declared missed.
    const { count: missed } = await this.prisma.recurringOccurrence.updateMany({
      where: {
        status: OccurrenceStatus.upcoming,
        dueDate: { lt: addDays(today, -MISSED_GRACE_DAYS) },
        recurringExpense: { trackingMode: RecurringTrackingMode.manual },
      },
      data: { status: OccurrenceStatus.missed },
    });
    // A personal loan's payments are overdue the day after (no grace).
    const { count: missedLoans } =
      await this.prisma.recurringOccurrence.updateMany({
        where: {
          status: OccurrenceStatus.upcoming,
          dueDate: { lt: today },
          recurringExpense: {
            trackingMode: RecurringTrackingMode.manual,
            debt: { loanType: LoanType.personal },
          },
        },
        data: { status: OccurrenceStatus.missed },
      });

    // Personal loans have their own reminders (LoanRemindersService).
    const debtIds = expenses.flatMap((e) => (e.debtId ? [e.debtId] : []));
    const personal = new Set(
      debtIds.length === 0
        ? []
        : (
            await this.prisma.debt.findMany({
              where: { loanType: LoanType.personal, id: { in: debtIds } },
              select: { id: true },
            })
          ).map((d) => d.id),
    );
    const notified = await this.createReminders(
      expenses.filter((e) => !e.debtId || !personal.has(e.debtId)),
      today,
    );
    return { generated, missed: missed + missedLoans, notified };
  }

  private async createReminders(
    expenses: RecurringExpenseRow[],
    today: Date,
  ): Promise<number> {
    const until = addDays(today, REMINDER_DAYS_AHEAD);
    const reminders: Prisma.NotificationCreateManyInput[] = [];

    for (const expense of expenses) {
      if (expense.trackingMode === RecurringTrackingMode.automatic) continue;

      for (const dueDate of dueDatesBetween(expense, today, until)) {
        const day = dueDate.toISOString().slice(0, 10);
        reminders.push({
          userId: expense.userId,
          type: NotificationType.recurring,
          title: `${expense.name} vence el ${day}`,
          message: `Pago de ${expense.name}: ${Number(expense.amount).toFixed(2)} ${expense.currency}${expense.isVariableAmount ? ' (aprox.)' : ''}.`,
          scheduledAt: dueDate,
          relatedEntityType: 'recurring_expense_due',
          // One reminder per expense and due date.
          relatedEntityId: `${expense.id}:${day}`,
        });
      }
    }
    if (reminders.length === 0) return 0;

    const existing = await this.prisma.notification.findMany({
      where: {
        relatedEntityType: 'recurring_expense_due',
        relatedEntityId: { in: reminders.map((r) => r.relatedEntityId!) },
      },
      select: { relatedEntityId: true },
    });
    const seen = new Set(existing.map((n) => n.relatedEntityId));
    const fresh = reminders.filter((r) => !seen.has(r.relatedEntityId!));
    if (fresh.length === 0) return 0;

    const { count } = await this.prisma.notification.createMany({
      data: fresh,
    });
    return count;
  }

  private async getOwned(id: string, userId: string) {
    const expense = await this.prisma.recurringExpense.findFirst({
      where: { id, userId },
    });
    if (!expense) {
      throw new NotFoundError('Recurring expense not found');
    }
    return expense;
  }

  private async getOwnedOccurrence(id: string, userId: string) {
    const occurrence = await this.prisma.recurringOccurrence.findFirst({
      where: { id, recurringExpense: { userId } },
      include: { recurringExpense: true },
    });
    if (!occurrence) {
      throw new NotFoundError('Recurring payment not found');
    }
    if (
      occurrence.recurringExpense.trackingMode ===
      RecurringTrackingMode.reminder
    ) {
      throw new ValidationError('Reminder-only expenses have no payment state');
    }
    return occurrence;
  }

  private validateRule(rule: {
    amount: number;
    interval: number;
    startDate: Date;
    endDate: Date | null;
    kind: RecurringExpenseKind;
    installmentsTotal: number | null;
    installmentsPaid: number;
  }) {
    if (!(rule.amount > 0)) {
      throw new ValidationError('Amount must be greater than zero');
    }
    if (
      !Number.isInteger(rule.interval) ||
      rule.interval < 1 ||
      rule.interval > 12
    ) {
      throw new ValidationError('Interval must be an integer between 1 and 12');
    }
    if (rule.endDate && rule.endDate < rule.startDate) {
      throw new ValidationError('End date must be on or after the start date');
    }
    if (rule.kind === RecurringExpenseKind.installment) {
      if (!rule.installmentsTotal || rule.installmentsTotal < 1) {
        throw new ValidationError(
          'Installment expenses need the total number of installments',
        );
      }
      if (rule.installmentsPaid > rule.installmentsTotal) {
        throw new ValidationError(
          'Paid installments cannot exceed the total installments',
        );
      }
    }
  }

  private async validateReferences(
    userId: string,
    refs: { accountId?: string; categoryId?: string; debtId?: string },
    expenseId?: string,
  ) {
    if (refs.accountId) {
      const account = await this.prisma.account.findFirst({
        where: { id: refs.accountId, userId },
        select: { id: true },
      });
      if (!account) throw new NotFoundError('Account not found');
    }
    if (refs.categoryId) {
      const category = await this.prisma.category.findFirst({
        where: { id: refs.categoryId, OR: [{ userId }, { userId: null }] },
        select: { id: true },
      });
      if (!category) throw new NotFoundError('Category not found');
    }
    if (refs.debtId) {
      const debt = await this.prisma.debt.findFirst({
        where: { id: refs.debtId, userId },
        include: { recurringExpense: { select: { id: true } } },
      });
      if (!debt) throw new NotFoundError('Debt not found');
      if (debt.recurringExpense && debt.recurringExpense.id !== expenseId) {
        throw new ConflictError(
          'This debt is already paid by another recurring expense',
        );
      }
    }
  }

  private rethrowUniqueViolation(error: unknown) {
    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === 'P2002'
    ) {
      throw new ConflictError(
        'A recurring expense with this name already exists',
      );
    }
  }

  private normalizePattern(pattern?: string | null) {
    const value = pattern?.trim().toUpperCase();
    return value ? value : null;
  }

  private today(): Date {
    return toDateOnly(new Date());
  }

  mapExpense(row: RecurringExpenseRow): RecurringExpense {
    const amount = Number(row.amount);
    return {
      id: row.id,
      version: row.version,
      name: row.name,
      kind: row.kind,
      trackingMode: row.trackingMode,
      frequency: row.frequency,
      interval: row.interval,
      startDate: row.startDate,
      endDate: row.endDate ?? undefined,
      amount,
      isVariableAmount: row.isVariableAmount,
      currency: row.currency,
      originalAmount:
        row.originalAmount === null ? undefined : Number(row.originalAmount),
      originalCurrency: row.originalCurrency ?? undefined,
      accountId: row.accountId ?? undefined,
      categoryId: row.categoryId ?? undefined,
      debtId: row.debtId ?? undefined,
      merchantPattern: row.merchantPattern ?? undefined,
      installmentsTotal: row.installmentsTotal ?? undefined,
      installmentsPaid: row.installmentsPaid,
      active: row.active,
      notes: row.notes ?? undefined,
      nextDueDate: row.nextDueDate ?? undefined,
      essentialLevel: row.essentialLevel ?? undefined,
      essentialReason: row.essentialReason ?? undefined,
      monthlyCost: monthlyEquivalent(amount, row.frequency, row.interval),
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
    };
  }

  /** The doubtful match an open (or paid without movement) payment is waiting on. */
  private matchOf(occurrence: {
    status: OccurrenceStatus;
    transactionId: string | null;
    matchSuggestions: (RecurringMatchSuggestionRow & {
      transaction: {
        txnDate: Date;
        amount: Prisma.Decimal;
        currency: string;
        merchantName: string | null;
        description: string | null;
      };
    })[];
  }): RecurringMatch | undefined {
    const match = occurrence.matchSuggestions?.[0];
    if (!match || occurrence.transactionId) return undefined;
    if (occurrence.status === OccurrenceStatus.skipped) return undefined;
    const t = match.transaction;
    return {
      id: match.id,
      version: match.version,
      transactionId: match.transactionId,
      date: t.txnDate,
      amount: Number(t.amount),
      currency: t.currency,
      description: t.merchantName || t.description || '',
      reason: match.reason,
    };
  }

  mapOccurrence(row: RecurringOccurrenceRow): RecurringOccurrence {
    return {
      id: row.id,
      recurringExpenseId: row.recurringExpenseId,
      dueDate: row.dueDate,
      expectedAmount: Number(row.expectedAmount),
      status: row.status,
      transactionId: row.transactionId ?? undefined,
      paidAt: row.paidAt ?? undefined,
      matchedBy: row.matchedBy ?? undefined,
    };
  }
}

/**
 * The original price of an expense charged in another currency: both or
 * neither (null clears it), the code in capitals.
 */
function originalPrice(
  input: { originalAmount?: number | null; originalCurrency?: string | null },
  current?: { originalAmount: unknown; originalCurrency: string | null },
): { originalAmount?: number | null; originalCurrency?: string | null } {
  if (
    input.originalAmount === undefined &&
    input.originalCurrency === undefined
  ) {
    return {};
  }
  const amount =
    input.originalAmount !== undefined
      ? input.originalAmount
      : current?.originalAmount == null
        ? null
        : Number(current.originalAmount);
  const currency =
    input.originalCurrency !== undefined
      ? input.originalCurrency
      : (current?.originalCurrency ?? null);
  if ((amount == null) !== (currency == null || currency.trim() === '')) {
    throw new ValidationError(
      'The original price needs both its amount and its currency',
    );
  }
  if (amount == null) return { originalAmount: null, originalCurrency: null };
  return {
    originalAmount: amount,
    originalCurrency: currency!.trim().toUpperCase(),
  };
}
