import {
  DebtChargeDestination,
  DebtStatus,
  LoanType,
  OccurrenceMatchSource,
  OccurrenceStatus,
  Prisma,
  TransactionSource,
  TransactionType,
} from '@finnit/database';
import {
  appliedEffect,
  effectOf,
  moveBalance,
} from '../../common/utils/balance-effect.util';
import {
  addDays,
  dueDatesAfter,
  dueDatesBetween,
  toDateOnly,
} from '../recurring-expenses/schedule.util';
import {
  planInstallments,
  planPersonalInstallments,
  rebuildInstallments,
  type StoredPlan,
} from '@finnit/rules/charge-installments';
import { dayOf, paysByInstallments } from '@finnit/rules/lender-payment';
import { localToday } from '../../common/utils/local-date.util';
import { chargeDueDates, splitInstallments } from './loan-math';
import {
  debtStatusOf,
  initialChargeId,
  isLoanContainer,
  isScheduledByCharges,
} from '@finnit/rules/debt-ledger';

type Client = Prisma.TransactionClient;

// The pure rules live in @finnit/rules (shared with the apps, offline).
export {
  balanceOf,
  financedCharges,
  initialChargeId,
  isLoanContainer,
  isPurchaseFinancing,
  isScheduledByCharges,
  totalOwedOf,
} from '@finnit/rules/debt-ledger';

/**
 * Marks the debt paid off when nothing is owed (and stops its schedule), or
 * active again when a charge or a reopened payment makes it owe money.
 */
export async function syncDebtStatus(tx: Client, debtId: string) {
  // A personal loan's payments sit on its debts' installments.
  if (await reconcileLenderItems(tx, debtId)) {
    await deriveLoanOccurrences(tx, debtId);
  }
  const debt = await tx.debt.findUnique({
    where: { id: debtId },
    include: { payments: true, charges: true, recurringExpense: true },
  });
  if (!debt) return;

  // Nothing owed yet (a personal loan started at 0) is not paid off.
  const status: DebtStatus = debtStatusOf(debt);
  if (status !== debt.status) {
    await tx.debt.update({ where: { id: debtId }, data: { status } });
  }

  const expense = debt.recurringExpense;
  if (!expense) return;
  if (status === DebtStatus.paid_off && expense.active) {
    await tx.recurringExpense.update({
      where: { id: expense.id },
      data: { active: false, nextDueDate: null },
    });
    await tx.recurringOccurrence.deleteMany({
      where: {
        recurringExpenseId: expense.id,
        status: OccurrenceStatus.upcoming,
      },
    });
  } else if (status === DebtStatus.active && !expense.active) {
    await tx.recurringExpense.update({
      where: { id: expense.id },
      data: { active: true },
    });
  }
}

export interface MovementInput {
  userId: string;
  accountId: string;
  type: TransactionType;
  amount: number;
  date: Date;
  description: string;
  categoryId?: string | null;
}

/**
 * A manual movement created inside the caller's DB transaction, with its
 * effect on the account balance: income and deposits add, expenses take.
 */
export async function createMovement(tx: Client, input: MovementInput) {
  const account = await tx.account.findFirst({
    where: { id: input.accountId, userId: input.userId },
    select: { id: true, currency: true },
  });
  if (!account) return null;

  const moneyIn =
    input.type === TransactionType.income ||
    input.type === TransactionType.adjustment;
  const effect = moneyIn ? input.amount : -input.amount;
  const transaction = await tx.transaction.create({
    data: {
      userId: input.userId,
      accountId: account.id,
      categoryId: input.categoryId ?? null,
      type: input.type,
      amount: input.amount,
      balanceEffect: effect,
      currency: account.currency,
      txnDate: toDateOnly(input.date),
      description: input.description,
      merchantName: input.description,
      source: TransactionSource.manual,
    },
  });
  await moveBalance(tx, account.id, effect);
  return transaction;
}

/**
 * The installments of a charge paid before registering it, as of where they
 * fall on the loan's schedule: the first `installmentsPaid` (amount, due
 * date). Empty without installments or a schedule.
 */
export function paidInstallments(
  rule: Parameters<typeof dueDatesAfter>[0] | null,
  charge: {
    date: Date;
    totalToRepay: number;
    installments: number | null;
    installmentsPaid: number;
    firstPaymentDate: Date | null;
  },
): { date: Date; amount: number }[] {
  if (!rule || !charge.installments || charge.installmentsPaid <= 0) return [];
  const dates = chargeDueDates(rule, {
    ...charge,
    installments: charge.installments,
  });
  const amounts = splitInstallments(charge.totalToRepay, dates.length);
  return dates
    .slice(0, charge.installmentsPaid)
    .map((date, i) => ({ date, amount: amounts[i] }));
}

/**
 * Due dates (as times) of a loan's scheduled payments really paid: with a
 * movement, or in part. Their installments don't change any more. (A
 * payment marked paid without a movement is one made before registering
 * the loan: those follow the purchases' terms.)
 */
export async function paidDueDates(
  tx: Client,
  expenseId: string,
): Promise<Set<number>> {
  const settled = await tx.recurringOccurrence.findMany({
    where: {
      recurringExpenseId: expenseId,
      OR: [
        { status: OccurrenceStatus.paid, transactionId: { not: null } },
        { paidAmount: { gt: 0 } },
      ],
    },
    select: { dueDate: true, originalDueDate: true },
  });
  return new Set(
    settled.map((o) => (o.originalDueDate ?? o.dueDate).getTime()),
  );
}

/** Writes installments of a charge (only what changed) and deletes `remove`. */
export async function writeInstallments(
  tx: Client,
  chargeId: string,
  rows: StoredPlan[],
  remove: string[] = [],
  /** A date: the user changed them; null: worked out again (no longer edited). */
  editedAt?: Date | null,
) {
  if (remove.length > 0) {
    await tx.debtChargeInstallment.deleteMany({
      where: { id: { in: remove }, chargeId },
    });
  }
  const existing = new Map(
    (
      await tx.debtChargeInstallment.findMany({
        where: { id: { in: rows.map((row) => row.id) } },
      })
    ).map((row) => [row.id, row]),
  );
  for (const row of rows) {
    const current = existing.get(row.id);
    if (!current) {
      await tx.debtChargeInstallment.create({
        data: {
          id: row.id,
          number: row.number,
          dueDate: row.dueDate,
          amount: row.amount,
          chargeId,
          editedAt: editedAt ?? null,
        },
      });
    } else if (
      (current.dueDate?.getTime() ?? null) !==
        (row.dueDate?.getTime() ?? null) ||
      Number(current.amount) !== row.amount ||
      current.number !== row.number ||
      (editedAt === null && current.editedAt !== null)
    ) {
      await tx.debtChargeInstallment.update({
        where: { id: row.id },
        data: {
          number: row.number,
          dueDate: row.dueDate,
          amount: row.amount,
          ...(editedAt !== undefined && { editedAt }),
        },
      });
    }
  }
}

/**
 * Makes a charge's stored installments match its terms. `ensure` builds
 * them when there are none (or when the loan's schedule changed under
 * them: a date that is no longer a due date); `rebuild` works the open ones
 * out again after the terms changed (paid ones stay). A charge without
 * installments, or of a loan not scheduled by its charges, has none.
 */
export async function syncChargeInstallments(
  tx: Client,
  chargeId: string,
  mode: 'ensure' | 'rebuild' = 'ensure',
) {
  const charge = await tx.debtCharge.findUnique({
    where: { id: chargeId },
    include: {
      schedule: true,
      debt: { select: { loanType: true, installmentAmount: true } },
    },
  });
  if (!charge) return;
  const rule = await tx.recurringExpense.findUnique({
    where: { debtId: charge.debtId },
  });
  if (isPaidByInstallments(charge.debt)) {
    await syncPersonalInstallments(tx, charge, rule, mode);
    return;
  }
  if (!rule || !charge.installments || !isScheduledByCharges(charge.debt)) {
    if (charge.schedule.length > 0) {
      await tx.debtChargeInstallment.deleteMany({ where: { chargeId } });
    }
    return;
  }
  const terms = {
    date: charge.date,
    firstPaymentDate: charge.firstPaymentDate,
    totalToRepay: Number(charge.totalToRepay),
    installments: charge.installments,
    installmentsPaid: charge.installmentsPaid,
  };
  if (charge.schedule.length === 0) {
    await writeInstallments(
      tx,
      chargeId,
      planInstallments(rule, chargeId, terms),
    );
    return;
  }
  let rebuild = mode === 'rebuild';
  if (!rebuild) {
    const times = charge.schedule.flatMap((row) =>
      row.dueDate ? [row.dueDate.getTime()] : [],
    );
    const onSchedule = new Set(
      dueDatesBetween(
        rule,
        new Date(Math.min(...times)),
        new Date(Math.max(...times)),
      ).map((d) => d.getTime()),
    );
    rebuild = times.some((time) => !onSchedule.has(time));
  }
  if (!rebuild) return;
  const { rows, remove } = rebuildInstallments(
    rule,
    chargeId,
    terms,
    charge.schedule,
    await paidDueDates(tx, rule.id),
  );
  // Worked out again: the open ones are no longer the user's (paid ones
  // keep their values; the mark doesn't matter for them).
  await writeInstallments(tx, chargeId, rows, remove, null);
}

/** `syncChargeInstallments('ensure')` for every charge of a debt. */
export async function ensureDebtInstallments(tx: Client, debtId: string) {
  const charges = await tx.debtCharge.findMany({
    where: { debtId },
    select: { id: true },
  });
  for (const charge of charges) await syncChargeInstallments(tx, charge.id);
}

/**
 * Rewrites the historical payments of a charge from its `installmentsPaid`
 * (they stay out of income and expense totals): the first stored
 * installments, or worked out from the terms when it has none.
 */
export async function syncChargeHistory(tx: Client, chargeId: string) {
  await syncChargeInstallments(tx, chargeId);
  await tx.debtPayment.deleteMany({ where: { chargeId } });
  const charge = await tx.debtCharge.findUniqueOrThrow({
    where: { id: chargeId },
    include: { schedule: { orderBy: { number: 'asc' } } },
  });
  const rule = await tx.recurringExpense.findUnique({
    where: { debtId: charge.debtId },
  });
  const paid =
    charge.schedule.length > 0
      ? charge.schedule
          .filter((row) => row.number <= charge.installmentsPaid)
          .map((row) => ({
            date: row.dueDate ?? charge.date,
            amount: Number(row.amount),
          }))
      : paidInstallments(rule, {
          ...charge,
          totalToRepay: Number(charge.totalToRepay),
        });
  if (paid.length === 0) return;
  await tx.debtPayment.createMany({
    data: paid.map((p) => ({
      debtId: charge.debtId,
      chargeId,
      isHistorical: true,
      amount: p.amount,
      date: p.date,
    })),
  });
}

/** Reverts and deletes a deposit created by `createMovement`. */
export async function deleteDeposit(tx: Client, transactionId: string) {
  const transaction = await tx.transaction.findUnique({
    where: { id: transactionId },
  });
  if (!transaction) return;
  await moveBalance(
    tx,
    transaction.accountId,
    -appliedEffect(effectOf(transaction), transaction.isPending),
  );
  await tx.transaction.delete({ where: { id: transactionId } });
}

/** Default purchase date of a financed purchase: the day before its first payment. */
export function defaultPurchaseDate(firstPaymentDate: Date): Date {
  return addDays(toDateOnly(firstPaymentDate), -1);
}

/**
 * Moves a container's first amount from the debt to a charge, exactly as
 * migration 20261128090000_loan_containers does: the charge gets the terms
 * `financedCharges` derived from the debt, so the balance and the schedule
 * stay the same. Payments are not touched. No-op for other loans or when
 * the first amount is 0 (a personal loan started empty).
 */
export async function moveInitialAmountToCharge(tx: Client, debtId: string) {
  const debt = await tx.debt.findUniqueOrThrow({ where: { id: debtId } });
  if (!isLoanContainer(debt)) return;
  const total = Number(debt.totalToRepay ?? debt.principal);
  if (!(Number(debt.principal) > 0 || total > 0)) return;
  const byCharges = isScheduledByCharges(debt);
  const installments =
    byCharges && debt.installmentsTotal && debt.startDate
      ? debt.installmentsTotal
      : null;
  await tx.debt.update({
    where: { id: debtId },
    data: {
      principal: 0,
      totalToRepay: null,
      description: null,
      destination: null,
      depositAddsToBalance: true,
      disbursementTransactionId: null,
      purposeCategoryId: null,
      lendingMethod: null,
      ...(byCharges
        ? {
            installmentsTotal: null,
            interestMode: null,
            interestRateAnnual: null,
            includesVat: false,
          }
        : {}),
    },
  });
  await tx.debtCharge.create({
    data: {
      id: initialChargeId(debtId),
      debtId,
      date: debt.startDate ?? toDateOnly(debt.createdAt),
      description: debt.description,
      principal: debt.principal,
      totalToRepay: total,
      installments,
      installmentsPaid: 0,
      firstPaymentDate: null,
      interestMode: installments ? debt.interestMode : null,
      interestRateAnnual:
        installments && debt.interestMode === 'rate'
          ? debt.interestRateAnnual
          : null,
      includesVat:
        Boolean(installments) &&
        debt.interestMode === 'rate' &&
        debt.includesVat,
      destination:
        debt.destination ??
        (debt.loanType === LoanType.purchase_financing
          ? DebtChargeDestination.purchase
          : DebtChargeDestination.deposit),
      depositAddsToBalance: debt.depositAddsToBalance,
      transactionId: debt.disbursementTransactionId,
      purposeCategoryId: debt.purposeCategoryId,
      lendingMethod: debt.lendingMethod,
    },
  });
}

// ── Personal loans: payments on their debts' installments ───────────────

/**
 * Personal loans without an agreed payment: every amount (charge) has its
 * installments (undated, one deadline, or at months) and payments go to
 * them (`DebtPaymentAllocation.installmentId`, `paidAmount`).
 */
export function isPaidByInstallments(debt: {
  loanType: string | null;
  installmentAmount: Prisma.Decimal | number | null;
}): boolean {
  return debt.loanType === LoanType.personal && paysByInstallments(debt);
}

/** A personal loan's charge: its installments from its terms (`planPersonalInstallments`). */
async function syncPersonalInstallments(
  tx: Client,
  charge: {
    id: string;
    date: Date;
    firstPaymentDate: Date | null;
    totalToRepay: Prisma.Decimal;
    installments: number | null;
    installmentsPaid: number;
    paymentDay: number | null;
    schedule: { id: string; number: number; dueDate: Date | null }[];
  },
  rule: Parameters<typeof dueDatesBetween>[0] | null,
  mode: 'ensure' | 'rebuild',
) {
  const planned = planPersonalInstallments(rule, charge.id, {
    date: charge.date,
    firstPaymentDate: charge.firstPaymentDate,
    totalToRepay: Number(charge.totalToRepay),
    installments: charge.installments,
    installmentsPaid: charge.installmentsPaid,
    paymentDay: charge.paymentDay,
  });
  if (charge.schedule.length > 0 && mode === 'ensure') return;
  // Paid money on rows that go is put back on the others (reconcile).
  const keep = new Set(planned.map((row) => row.id));
  await writeInstallments(
    tx,
    charge.id,
    planned,
    charge.schedule.filter((row) => !keep.has(row.id)).map((row) => row.id),
    charge.schedule.length > 0 ? null : undefined,
  );
}

const toCents = (n: number) => Math.round(n * 100);

/**
 * Puts a personal loan's payments on its installments, so what is left on
 * them adds up to its balance: installments paid before their charge was
 * registered are paid; what payments put on a scheduled payment moves to
 * that date's installments; allocations over an installment's amount are
 * cut; every payment's money on no installment is applied oldest first
 * (its own scheduled payment's date first, dated by date, undated last).
 * Then each installment's `paidAmount` is what is on it. Returns false for
 * other debts (nothing to do).
 */
export async function reconcileLenderItems(
  tx: Client,
  debtId: string,
): Promise<boolean> {
  const debt = await tx.debt.findUnique({
    where: { id: debtId },
    select: {
      loanType: true,
      installmentAmount: true,
      recurringExpense: { select: { id: true } },
    },
  });
  if (!debt || !isPaidByInstallments(debt)) return false;

  const loadCharges = () =>
    tx.debtCharge.findMany({
      where: { debtId },
      orderBy: [{ date: 'asc' }, { createdAt: 'asc' }],
      include: {
        schedule: {
          orderBy: { number: 'asc' },
          include: { allocations: { orderBy: { createdAt: 'asc' } } },
        },
      },
    });
  let charges = await loadCharges();
  const missing = charges.filter((c) => c.schedule.length === 0);
  for (const charge of missing) await syncChargeInstallments(tx, charge.id);
  if (missing.length > 0) charges = await loadCharges();

  type Row = (typeof charges)[number]['schedule'][number] & {
    chargeDate: Date;
    historical: boolean;
    onIt: number;
  };
  const rows: Row[] = charges.flatMap((charge) =>
    charge.schedule.map((row) => ({
      ...row,
      chargeDate: charge.date,
      historical: row.number <= charge.installmentsPaid,
      onIt: 0,
    })),
  );
  const allocated = new Map<string, number>(); // payment → cents on rows

  // Existing allocations: none on historical rows, never over the amount.
  for (const row of rows) {
    const limit = row.historical ? 0 : toCents(Number(row.amount));
    for (const a of row.allocations) {
      const amount = toCents(Number(a.amount));
      const fits = Math.max(0, Math.min(amount, limit - row.onIt));
      if (fits === 0) {
        await tx.debtPaymentAllocation.delete({ where: { id: a.id } });
        continue;
      }
      if (fits < amount) {
        await tx.debtPaymentAllocation.update({
          where: { id: a.id },
          data: { amount: fits / 100 },
        });
      }
      row.onIt += fits;
      allocated.set(a.paymentId, (allocated.get(a.paymentId) ?? 0) + fits);
    }
  }

  const sorted = [...rows].sort((a, b) => {
    const da = a.dueDate?.getTime() ?? Infinity;
    const db = b.dueDate?.getTime() ?? Infinity;
    return (
      da - db ||
      a.chargeDate.getTime() - b.chargeDate.getTime() ||
      a.number - b.number
    );
  });
  const give = async (
    paymentId: string,
    cents: number,
    first: (row: Row) => boolean,
  ) => {
    let left = cents;
    const order = [...sorted.filter(first), ...sorted.filter((r) => !first(r))];
    for (const row of order) {
      if (left <= 0) break;
      if (row.historical) continue;
      const due = toCents(Number(row.amount)) - row.onIt;
      if (due <= 0) continue;
      const part = Math.min(left, due);
      const existing = await tx.debtPaymentAllocation.findUnique({
        where: {
          paymentId_installmentId: { paymentId, installmentId: row.id },
        },
      });
      if (existing) {
        await tx.debtPaymentAllocation.update({
          where: { id: existing.id },
          data: { amount: (toCents(Number(existing.amount)) + part) / 100 },
        });
      } else {
        await tx.debtPaymentAllocation.create({
          data: { paymentId, installmentId: row.id, amount: part / 100 },
        });
      }
      row.onIt += part;
      left -= part;
    }
    return cents - left;
  };

  // Split payments on scheduled payments go to that date's installments.
  const onOccurrences = debt.recurringExpense
    ? await tx.debtPaymentAllocation.findMany({
        where: {
          occurrence: { recurringExpenseId: debt.recurringExpense.id },
        },
        include: {
          occurrence: { select: { dueDate: true, originalDueDate: true } },
        },
        orderBy: { createdAt: 'asc' },
      })
    : [];
  for (const a of onOccurrences) {
    const day = (
      a.occurrence!.originalDueDate ?? a.occurrence!.dueDate
    ).getTime();
    const given = await give(
      a.paymentId,
      toCents(Number(a.amount)),
      (row) => row.dueDate?.getTime() === day,
    );
    allocated.set(a.paymentId, (allocated.get(a.paymentId) ?? 0) + given);
    await tx.debtPaymentAllocation.delete({ where: { id: a.id } });
  }

  // Every payment's money on no installment, oldest payment first.
  const payments = await tx.debtPayment.findMany({
    where: { debtId, chargeId: null },
    orderBy: [{ date: 'asc' }, { id: 'asc' }],
    select: { id: true, amount: true, transactionId: true },
  });
  for (const payment of payments) {
    const floating =
      toCents(Number(payment.amount)) - (allocated.get(payment.id) ?? 0);
    if (floating <= 0) continue;
    const own =
      payment.transactionId && debt.recurringExpense
        ? await tx.recurringOccurrence.findFirst({
            where: {
              recurringExpenseId: debt.recurringExpense.id,
              transactionId: payment.transactionId,
            },
            select: { dueDate: true, originalDueDate: true },
          })
        : null;
    const day = own ? (own.originalDueDate ?? own.dueDate).getTime() : null;
    await give(payment.id, floating, (row) =>
      day !== null ? row.dueDate?.getTime() === day : false,
    );
  }

  for (const row of rows) {
    const paid = row.historical ? toCents(Number(row.amount)) : row.onIt;
    if (paid !== toCents(Number(row.paidAmount))) {
      await tx.debtChargeInstallment.update({
        where: { id: row.id },
        data: { paidAmount: paid / 100 },
      });
    }
  }
  return true;
}

/**
 * A personal loan's scheduled payments (the Pagos rows) follow their
 * installments: what is paid on that date's installments, and paid once
 * they are; one paid that way goes back to open (missed when past) if they
 * no longer are. Payments linked to a movement as a whole stay paid.
 */
export async function deriveLoanOccurrences(tx: Client, debtId: string) {
  const debt = await tx.debt.findUnique({
    where: { id: debtId },
    select: {
      loanType: true,
      installmentAmount: true,
      recurringExpense: { select: { id: true } },
    },
  });
  if (!debt || !isPaidByInstallments(debt)) return;
  const expense = debt.recurringExpense;
  if (!expense) return;
  const rows = await tx.debtChargeInstallment.findMany({
    where: { charge: { debtId }, dueDate: { not: null } },
    include: { charge: { select: { installmentsPaid: true } } },
  });
  const byDay = new Map<string, { amount: number; paid: number }>();
  for (const row of rows) {
    // Paid before registering it: not part of the scheduled payment.
    if (row.number <= row.charge.installmentsPaid) continue;
    const key = dayOf(row.dueDate)!;
    const sum = byDay.get(key) ?? { amount: 0, paid: 0 };
    sum.amount += toCents(Number(row.amount));
    sum.paid += toCents(Number(row.paidAmount));
    byDay.set(key, sum);
  }
  const today = localToday().getTime();
  const occurrences = await tx.recurringOccurrence.findMany({
    where: {
      recurringExpenseId: expense.id,
      status: { not: OccurrenceStatus.skipped },
    },
  });
  for (const o of occurrences) {
    const sum = byDay.get(dayOf(o.originalDueDate ?? o.dueDate)!);
    if (!sum) continue;
    const expected = toCents(Number(o.expectedAmount));
    const paid = Math.min(sum.paid, expected);
    const settled = expected > 0 && sum.paid >= expected;
    const open =
      o.status === OccurrenceStatus.upcoming ||
      o.status === OccurrenceStatus.missed;
    const data: Prisma.RecurringOccurrenceUpdateInput = {};
    if (paid !== toCents(Number(o.paidAmount))) data.paidAmount = paid / 100;
    if (open && settled) {
      data.status = OccurrenceStatus.paid;
      data.paidAt = new Date();
      data.matchedBy = o.matchedBy ?? OccurrenceMatchSource.manual;
    } else if (
      o.status === OccurrenceStatus.paid &&
      !settled &&
      !o.transactionId
    ) {
      data.status =
        o.dueDate.getTime() < today
          ? OccurrenceStatus.missed
          : OccurrenceStatus.upcoming;
      data.paidAt = null;
      data.matchedBy = null;
    }
    if (Object.keys(data).length > 0) {
      await tx.recurringOccurrence.update({ where: { id: o.id }, data });
    }
  }
}
