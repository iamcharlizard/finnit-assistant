/**
 * Every payment of a loan by date: the scheduled payments already generated
 * (paid, missed, open), then the projected ones until what is owed is
 * covered, and historical payments without a schedule. Pure: the API and
 * the apps (offline) pass the debt's rows.
 */
import { LoanInterestMode, OccurrenceStatus, type RecurringFrequency } from './enums';
import {
  balanceOf,
  financedCharges,
  isLoanContainer,
  isScheduledByCharges,
  totalOwedOf,
  type FinancingDebt,
  type LedgerDebt,
  type Num,
} from './debt-ledger';
import { amortizationSchedule, amountDue, chargeInstallments } from './loan-math';
import { addDays, dueDatesAfter, type ScheduleRule } from './schedule';

/** Projected payments listed at most (a 50-year weekly loan). */
const MAX_PROJECTED = 2_600;

const cents = (amount: number) => Math.round(amount * 100) / 100;

export interface LoanScheduleRow {
  dueDate: Date;
  amount: number;
  paidAmount: number;
  status: OccurrenceStatus;
  occurrenceId?: string;
  transactionId?: string;
  isHistorical: boolean;
  projected: boolean;
  originalDueDate?: Date;
  /** What it pays: each purchase's installment (its stored id and charge, when known). */
  installments?: { number: number; of: number; amount: number; description?: string; id?: string; chargeId?: string }[];
  principal?: number;
  interest?: number;
  vat?: number;
  fee?: number;
  balance: number;
}

type Item = Omit<LoanScheduleRow, 'balance'>;

export interface ScheduleOccurrence {
  id: string;
  dueDate: Date;
  originalDueDate: Date | null;
  expectedAmount: Num;
  paidAmount: Num;
  status: OccurrenceStatus;
  transactionId: string | null;
}

export interface ScheduleDebt extends LedgerDebt, FinancingDebt {
  loanType: string | null;
  installmentAmount: Num | null;
  interestMode: string | null;
  interestRateAnnual: Num | null;
  paymentFrequency: RecurringFrequency | null;
  includesVat: boolean;
  periodicFee: Num | null;
  payments: { amount: Num; date: Date; isHistorical: boolean; chargeId: string | null }[];
  charges: (FinancingDebt['charges'][number] & {
    principal: Num;
    interestMode: string | null;
    interestRateAnnual: Num | null;
    includesVat: boolean;
  })[];
  recurringExpense:
    | (ScheduleRule & { active: boolean; amount: Num; occurrences: ScheduleOccurrence[] })
    | null;
}

export function loanSchedule(debt: ScheduleDebt): LoanScheduleRow[] {
  // Historical payments of the loan's own schedule, by date. Those of a
  // charge's installments are listed apart (several may share a date).
  const historicalByDate = new Map(
    debt.payments.filter((p) => p.isHistorical && !p.chargeId).map((p) => [p.date.getTime(), p]),
  );
  const chargePaidByDate = new Map<number, number>();
  for (const p of debt.payments) {
    if (!p.isHistorical || !p.chargeId) continue;
    const key = p.date.getTime();
    chargePaidByDate.set(key, cents((chargePaidByDate.get(key) ?? 0) + Number(p.amount)));
  }
  const expense = debt.recurringExpense;
  const occurrences = [...(expense?.occurrences ?? [])].sort((a, b) => a.dueDate.getTime() - b.dueDate.getTime());
  // The date the schedule gave each row (a moved payment keeps it).
  const scheduleDate = new Map<Item, Date>();
  const items: Item[] = occurrences.map((o) => {
    const item: Item = {
      dueDate: o.dueDate,
      amount: Number(o.expectedAmount),
      paidAmount: Number(o.paidAmount),
      status: o.status,
      occurrenceId: o.id,
      transactionId: o.transactionId ?? undefined,
      isHistorical: o.status === OccurrenceStatus.paid && !o.transactionId && historicalByDate.has(o.dueDate.getTime()),
      projected: false,
      originalDueDate: o.originalDueDate ?? undefined,
    };
    scheduleDate.set(item, o.originalDueDate ?? o.dueDate);
    return item;
  });
  // Historical payments that are not one of the scheduled dates.
  const scheduled = new Set(items.map((i) => (scheduleDate.get(i) ?? i.dueDate).getTime()));
  for (const payment of historicalByDate.values()) {
    if (scheduled.has(payment.date.getTime())) continue;
    items.push({
      dueDate: payment.date,
      amount: Number(payment.amount),
      paidAmount: 0,
      status: OccurrenceStatus.paid,
      isHistorical: true,
      projected: false,
    });
  }
  // Rows of charge installments paid before registering them.
  const chargeHistory = new Set<Item>();
  for (const [time, amount] of chargePaidByDate) {
    const item: Item = {
      dueDate: new Date(time),
      amount,
      paidAmount: 0,
      status: OccurrenceStatus.paid,
      isHistorical: true,
      projected: false,
    };
    chargeHistory.add(item);
    items.push(item);
  }

  // Loans scheduled by their charges: what each payment covers.
  const byCharge = expense && isScheduledByCharges(debt) ? chargeInstallments(expense, financedCharges(debt)) : null;
  const amounts = byCharge ? new Map([...byCharge].map(([time, due]) => [time, amountDue(due)])) : null;

  if (expense?.active) {
    // Still owed beyond the payments already scheduled.
    let left = cents(
      balanceOf(debt) -
        items
          .filter((i) => i.status === OccurrenceStatus.upcoming || i.status === OccurrenceStatus.missed)
          .reduce((sum, i) => sum + i.amount - i.paidAmount, 0),
    );
    const generated = occurrences.map((o) => (o.originalDueDate ?? o.dueDate).getTime());
    const last = generated.length > 0 ? new Date(Math.max(...generated)) : addDays(expense.startDate, -1);
    // Loans scheduled by their charges: the dates their installments fall
    // on (a personal loan's deadlines and card payment days need not be on
    // the rule).
    const dates = amounts
      ? [...amounts.keys()]
          .filter((time) => time > last.getTime())
          .sort((a, b) => a - b)
          .slice(0, MAX_PROJECTED)
          .map((time) => new Date(time))
      : dueDatesAfter(expense, last, MAX_PROJECTED);
    for (const dueDate of dates) {
      if (left <= 0) break;
      // Charges scheduled this way end: nothing is projected past them.
      if (amounts && dueDate.getTime() > Math.max(0, ...amounts.keys())) break;
      const due = amounts ? (amounts.get(dueDate.getTime()) ?? 0) : Number(expense.amount);
      if (due <= 0) continue;
      const amount = Math.min(due, left);
      items.push({
        dueDate,
        amount: cents(amount),
        paidAmount: 0,
        status: OccurrenceStatus.upcoming,
        isHistorical: false,
        projected: true,
      });
      left = cents(left - amount);
    }
  }

  if (byCharge) {
    for (const item of items) {
      // Each row names what it pays: a charge's installments paid before
      // registering it (`paid`), or the installments of that date still
      // counted as due (also on the loan's own paid-before rows: the first
      // amount, now a charge, kept those payments as the loan's).
      const due = byCharge
        .get((scheduleDate.get(item) ?? item.dueDate).getTime())
        ?.filter((d) => (chargeHistory.has(item) ? d.paid : !d.paid));
      if (due?.length) {
        item.installments = due.map((d) => ({
          number: d.number,
          of: d.of,
          amount: d.amount,
          description: d.description ?? undefined,
          id: d.id ?? undefined,
          chargeId: d.chargeId ?? undefined,
        }));
      }
    }
  }

  items.sort((a, b) => a.dueDate.getTime() - b.dueDate.getTime());
  return withBreakdown(debt, items);
}

/**
 * The amortization table: for a loan given by its rate (and nothing added
 * to it), each payment split into principal, interest, VAT and fee, with
 * the principal left. Any other loan gets what is still owed after each
 * payment.
 */
export function withBreakdown(
  debt: Pick<
    ScheduleDebt,
    | 'principal'
    | 'totalToRepay'
    | 'interestMode'
    | 'interestRateAnnual'
    | 'installmentsTotal'
    | 'paymentFrequency'
    | 'includesVat'
    | 'periodicFee'
    | 'loanType'
  > & {
    charges: {
      principal: Num;
      totalToRepay: Num;
      interestMode: string | null;
      interestRateAnnual: Num | null;
      installments: number | null;
      includesVat: boolean;
    }[];
  },
  items: Item[],
): LoanScheduleRow[] {
  const fee = debt.periodicFee === null ? 0 : Number(debt.periodicFee);
  // A purchase financing or personal loan with a single purchase given by
  // its rate: that purchase's table (its terms are the charge's).
  const [only] = debt.charges;
  const terms =
    isLoanContainer(debt) && debt.charges.length === 1 && only
      ? {
          principal: only.principal,
          interestMode: only.interestMode,
          interestRateAnnual: only.interestRateAnnual,
          installments: only.installments,
          includesVat: only.includesVat,
        }
      : debt.charges.length === 0
        ? {
            principal: debt.principal,
            interestMode: debt.interestMode,
            interestRateAnnual: debt.interestRateAnnual,
            installments: debt.installmentsTotal,
            includesVat: debt.includesVat,
          }
        : null;
  if (
    terms &&
    terms.interestMode === LoanInterestMode.rate &&
    terms.interestRateAnnual !== null &&
    terms.installments &&
    debt.paymentFrequency
  ) {
    const rows = amortizationSchedule({
      principal: Number(terms.principal),
      annualRatePercent: Number(terms.interestRateAnnual),
      installments: terms.installments,
      frequency: debt.paymentFrequency,
      includesVat: terms.includesVat,
    });
    return items.map((item, i) => {
      const row = rows[i];
      if (!row) return { ...item, balance: 0 };
      return {
        ...item,
        principal: row.principal,
        interest: row.interest,
        vat: row.vat,
        fee: fee > 0 ? fee : undefined,
        balance: row.balance,
      };
    });
  }
  let left = totalOwedOf(debt);
  return items.map((item) => {
    left = cents(Math.max(0, left - item.amount));
    return { ...item, balance: left };
  });
}
