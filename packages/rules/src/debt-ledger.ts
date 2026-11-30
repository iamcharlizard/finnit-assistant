/**
 * What a debt owes, from its rows: balance, total owed, the installments its
 * charges finance, its status and what it asks each month. Pure; the API
 * passes Prisma rows (decimals) and the apps plain JSON rows (numbers or
 * strings), so amounts go through `Number()`.
 */
import { DebtStatus, LoanType, type RecurringFrequency } from './enums';
import { debtBalance, type FinancedCharge, type StoredInstallment } from './loan-math';
import { monthlyEquivalent } from './schedule';

/** A decimal as Prisma (Decimal) or JSON (number or string) gives it. */
export type Num = number | string | { toString(): string };

const cents = (n: number) => Math.round(n * 100) / 100;

export interface LedgerDebt {
  principal: Num;
  totalToRepay: Num | null;
  charges: { totalToRepay: Num }[];
  payments: { amount: Num }[];
}

/** Initial total + charges − every payment, never negative. */
export function balanceOf(debt: LedgerDebt): number {
  return debtBalance({
    principal: Number(debt.principal),
    totalToRepay: debt.totalToRepay === null ? null : Number(debt.totalToRepay),
    charges: debt.charges.map((c) => ({ totalToRepay: Number(c.totalToRepay) })),
    payments: debt.payments.map((p) => ({ amount: Number(p.amount) })),
  });
}

/** Everything ever owed: initial total + charges (the "deuda total"). */
export function totalOwedOf(debt: Pick<LedgerDebt, 'principal' | 'totalToRepay' | 'charges'>): number {
  const initial = Number(debt.totalToRepay ?? debt.principal);
  const charges = debt.charges.reduce((sum, c) => sum + Number(c.totalToRepay), 0);
  return cents(initial + charges);
}

/** Paid off when nothing is owed; nothing owed yet (a loan at 0) is still active. */
export function debtStatusOf(debt: LedgerDebt): DebtStatus {
  return balanceOf(debt) > 0 || totalOwedOf(debt) <= 0 ? DebtStatus.active : DebtStatus.paid_off;
}

export interface FinancingDebt {
  description: string | null;
  startDate: Date | null;
  principal: Num;
  totalToRepay: Num | null;
  installmentsTotal: number | null;
  charges: {
    id: string;
    date: Date;
    description: string | null;
    totalToRepay: Num;
    installments: number | null;
    installmentsPaid: number;
    firstPaymentDate: Date | null;
    /** Its stored installments, when loaded. */
    schedule?: StoredInstallment[] | null;
  }[];
}

/**
 * What a loan scheduled by its charges pays in installments: the initial
 * amount (on the debt's start date) when it has a term, plus every charge
 * with a term.
 */
export function financedCharges(debt: FinancingDebt): FinancedCharge[] {
  const charges: FinancedCharge[] = [];
  if (debt.installmentsTotal && debt.startDate) {
    charges.push({
      date: debt.startDate,
      totalToRepay: Number(debt.totalToRepay ?? debt.principal),
      installments: debt.installmentsTotal,
      description: debt.description,
      chargeId: null,
    });
  }
  for (const charge of debt.charges) {
    if (charge.installments) {
      charges.push({
        date: charge.date,
        totalToRepay: Number(charge.totalToRepay),
        installments: charge.installments,
        installmentsPaid: charge.installmentsPaid,
        firstPaymentDate: charge.firstPaymentDate,
        description: charge.description,
        chargeId: charge.id,
        schedule: charge.schedule ?? null,
      });
    }
  }
  // By purchase date: each payment lists what it covers in that order.
  return charges.sort((a, b) => a.date.getTime() - b.date.getTime());
}

export function isPurchaseFinancing(debt: { loanType: string | null }) {
  return debt.loanType === LoanType.purchase_financing;
}

/**
 * Loans whose payments come from their charges, each split into its own
 * installments: purchase financing, and personal loans without a fixed
 * payment (e.g. a purchase on the lender's card at 3 MSI).
 */
export function isScheduledByCharges(debt: { loanType: string | null; installmentAmount: Num | null }) {
  return isPurchaseFinancing(debt) || (debt.loanType === LoanType.personal && debt.installmentAmount === null);
}

/**
 * Purchase financing and personal loans are containers: every purchase or
 * amount, the first one too, is a DebtCharge; the debt only keeps the
 * loan's own data (name, lender, frequency, schedule).
 */
export function isLoanContainer(debt: { loanType: string | null }) {
  return debt.loanType === LoanType.purchase_financing || debt.loanType === LoanType.personal;
}

/** Id of the charge holding a container's first amount. */
export const initialChargeId = (debtId: string) => `initial-${debtId}`;

/** Monthly amount a debt asks for: its minimum, else its payments per month. */
export function monthlyPaymentOf(debt: {
  minPaymentAmount: Num | null;
  installmentAmount: Num | null;
  paymentFrequency: RecurringFrequency | null;
}): number {
  // Present (even 0) wins, like a Prisma Decimal, which is always truthy.
  if (debt.minPaymentAmount !== null && debt.minPaymentAmount !== undefined) return Number(debt.minPaymentAmount);
  if (debt.installmentAmount !== null && debt.installmentAmount !== undefined && debt.paymentFrequency) {
    return monthlyEquivalent(Number(debt.installmentAmount), debt.paymentFrequency, 1);
  }
  return 0;
}
