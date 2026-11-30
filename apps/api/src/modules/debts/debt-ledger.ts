import {
  DebtChargeDestination,
  DebtStatus,
  LoanType,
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
  toDateOnly,
} from '../recurring-expenses/schedule.util';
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
 * Rewrites the historical payments of a charge from its `installmentsPaid`
 * (they stay out of income and expense totals).
 */
export async function syncChargeHistory(tx: Client, chargeId: string) {
  await tx.debtPayment.deleteMany({ where: { chargeId } });
  const charge = await tx.debtCharge.findUniqueOrThrow({
    where: { id: chargeId },
  });
  const rule = await tx.recurringExpense.findUnique({
    where: { debtId: charge.debtId },
  });
  const paid = paidInstallments(rule, {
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
