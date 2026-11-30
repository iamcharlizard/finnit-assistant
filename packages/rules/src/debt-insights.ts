/**
 * Aggregations behind the debts charts: what is owed by type, what was paid
 * each month (historical payments included, counted apart), the balance
 * projected month by month and what is due soon. Pure; the service loads
 * the rows.
 */
import { DebtKind, LoanType, type RecurringFrequency } from './enums';
import { balanceOf, monthlyPaymentOf, totalOwedOf, type LedgerDebt, type Num } from './debt-ledger';
import { monthlyEquivalent } from './schedule';

/** Chart categories: loan types, cards, other debts and card MSI plans. */
export type DebtCategory =
  | 'institutional'
  | 'personal'
  | 'purchase_financing'
  | 'card'
  | 'other'
  | 'msi';

export type PaymentBucket = 'counted' | 'historical' | 'msi';

export interface DueItem {
  dueDate: Date;
  amount: number;
}

/** One debt (or MSI plan) as the projection sees it. */
export interface DebtStream {
  isMsi: boolean;
  remaining: number;
  /**
   * Scheduled payments still to make (overdue ones included). Interest is
   * already inside them. Null: pays `monthly` and accrues `monthlyRate`.
   */
  schedule: DueItem[] | null;
  monthly: number;
  /** Monthly rate as a fraction (unscheduled debts only). */
  monthlyRate: number;
}

const cents = (n: number) => Math.round(n * 100) / 100;
const DAY_MS = 86_400_000;

/** "2026-10" of a date-only value. */
export function monthKey(date: Date): string {
  return date.toISOString().slice(0, 7);
}

/** The `count` month keys ending with `today`'s month, oldest first. */
export function lastMonths(today: Date, count: number): string[] {
  const keys: string[] = [];
  for (let i = count - 1; i >= 0; i -= 1) {
    const d = new Date(
      Date.UTC(today.getUTCFullYear(), today.getUTCMonth() - i, 1),
    );
    keys.push(monthKey(d));
  }
  return keys;
}

/** The `count` month keys after `today`'s month. */
export function nextMonths(today: Date, count: number): string[] {
  const keys: string[] = [];
  for (let i = 1; i <= count; i += 1) {
    keys.push(
      monthKey(
        new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth() + i, 1)),
      ),
    );
  }
  return keys;
}

export interface PaidMonth {
  month: string;
  counted: number;
  historical: number;
  msi: number;
}

/** Payments per month and bucket over the given months (others dropped). */
export function paidByMonth(
  months: string[],
  payments: { date: Date; amount: number; bucket: PaymentBucket }[],
): PaidMonth[] {
  const rows = new Map(
    months.map((month) => [
      month,
      { month, counted: 0, historical: 0, msi: 0 },
    ]),
  );
  for (const payment of payments) {
    const row = rows.get(monthKey(payment.date));
    if (row) row[payment.bucket] += payment.amount;
  }
  return [...rows.values()].map((r) => ({
    month: r.month,
    counted: cents(r.counted),
    historical: cents(r.historical),
    msi: cents(r.msi),
  }));
}

export interface ProjectedMonth {
  month: string;
  /** Loans, cards and other debts owed at the end of the month. */
  debt: number;
  msi: number;
}

/**
 * Balance at the end of each coming month. Scheduled debts go down by their
 * payments of that month (overdue ones fall in the first month); the rest
 * accrue their rate and pay their monthly amount.
 */
export function projectBalances(
  today: Date,
  horizon: number,
  streams: DebtStream[],
): ProjectedMonth[] {
  const months = nextMonths(today, horizon);
  const first = months[0] ?? monthKey(today);
  const rows = months.map((month) => ({ month, debt: 0, msi: 0 }));

  for (const stream of streams) {
    let balance = stream.remaining;
    const due = new Map<string, number>();
    for (const item of stream.schedule ?? []) {
      // Due this month or overdue: paid in the first projected month.
      const key =
        monthKey(item.dueDate) <= monthKey(today)
          ? first
          : monthKey(item.dueDate);
      due.set(key, (due.get(key) ?? 0) + item.amount);
    }
    rows.forEach((row) => {
      if (balance > 0) {
        if (stream.schedule) {
          balance -= due.get(row.month) ?? 0;
        } else {
          balance = balance * (1 + stream.monthlyRate) - stream.monthly;
        }
        balance = Math.max(0, balance);
      }
      row[stream.isMsi ? 'msi' : 'debt'] += balance;
    });
  }
  return rows.map((r) => ({
    month: r.month,
    debt: cents(r.debt),
    msi: cents(r.msi),
  }));
}

export interface UpcomingTotals {
  days30: number;
  days60: number;
  days90: number;
}

/**
 * What is due within 30, 60 and 90 days (overdue included): scheduled
 * payments by date, and one monthly payment per 30 days for the rest.
 */
export function upcomingTotals(
  today: Date,
  streams: DebtStream[],
): UpcomingTotals {
  const totals = { days30: 0, days60: 0, days90: 0 };
  for (const stream of streams) {
    if (stream.remaining <= 0) continue;
    if (stream.schedule) {
      for (const item of stream.schedule) {
        const days = (item.dueDate.getTime() - today.getTime()) / DAY_MS;
        if (days <= 30) totals.days30 += item.amount;
        if (days <= 60) totals.days60 += item.amount;
        if (days <= 90) totals.days90 += item.amount;
      }
    } else {
      // Never more than what is owed.
      totals.days30 += Math.min(stream.monthly, stream.remaining);
      totals.days60 += Math.min(stream.monthly * 2, stream.remaining);
      totals.days90 += Math.min(stream.monthly * 3, stream.remaining);
    }
  }
  return {
    days30: cents(totals.days30),
    days60: cents(totals.days60),
    days90: cents(totals.days90),
  };
}

/** Months of income averaged for the debt load. */
export const INCOME_MONTHS = 3;

/** A debt with what the charts need (`schedule`: its open scheduled payments, if it has a schedule). */
export interface InsightDebt extends LedgerDebt {
  id: string;
  name: string;
  kind: string;
  loanType: string | null;
  interestRateAnnual: Num | null;
  installmentsTotal: number | null;
  installmentAmount: Num | null;
  minPaymentAmount: Num | null;
  paymentFrequency: RecurringFrequency | null;
  payments: { amount: Num; date: Date; isHistorical: boolean }[];
  linkedAccountName: string | null;
  recurringExpense: { nextDueDate: Date | null; installmentsPaid: number } | null;
  schedule: DueItem[] | null;
}

/** A card MSI plan of before card purchases became debts (a recurring expense). */
export interface InsightPlan {
  id: string;
  name: string;
  amount: Num;
  frequency: RecurringFrequency;
  interval: number;
  active: boolean;
  installmentsTotal: number;
  installmentsPaid: number;
  nextDueDate: Date | null;
  accountName: string | null;
}

export interface DebtInsightsResult {
  byType: { type: DebtCategory; remaining: number; totalOwed: number; paid: number; count: number }[];
  paidByMonth: PaidMonth[];
  projection: ProjectedMonth[];
  upcoming: UpcomingTotals;
  upcomingMsi: UpcomingTotals;
  monthlyPayments: number;
  msiMonthlyPayments: number;
  averageMonthlyIncome: number;
  msi: {
    id: string;
    debtId?: string;
    name: string;
    accountName?: string;
    installmentAmount: number;
    installmentsTotal: number;
    installmentsPaid: number;
    remaining: number;
    nextDueDate?: Date;
  }[];
}

export function categoryOf(kind: string, loanType: string | null): DebtCategory {
  if (kind === DebtKind.card) return 'card';
  if (loanType === LoanType.card_installments) return 'msi';
  if (kind === DebtKind.loan && loanType) return loanType as DebtCategory;
  return 'other';
}

/**
 * Numbers for the debts charts. Card MSI plans come apart in every figure,
 * so the screen can show them with or without them: they use a card's
 * credit line, loans don't.
 */
export function debtInsights(input: {
  today: Date;
  months: number;
  horizon: number;
  debts: InsightDebt[];
  plans: InsightPlan[];
  /** Paid occurrences of the MSI plans since the window's first month. */
  msiPaid: { date: Date; amount: number }[];
  /** Income of the INCOME_MONTHS before this month (counted in totals). */
  income: number;
}): DebtInsightsResult {
  const { today, debts, plans } = input;
  const window = lastMonths(today, input.months);
  const byType = new Map<DebtCategory, { remaining: number; totalOwed: number; paid: number; count: number }>();
  const add = (type: DebtCategory, values: { remaining: number; totalOwed: number; paid: number }) => {
    const row = byType.get(type) ?? { remaining: 0, totalOwed: 0, paid: 0, count: 0 };
    row.remaining += values.remaining;
    row.totalOwed += values.totalOwed;
    row.paid += values.paid;
    row.count += 1;
    byType.set(type, row);
  };

  const streams: DebtStream[] = [];
  const payments: { date: Date; amount: number; bucket: PaymentBucket }[] = [];
  let monthlyPayments = 0;
  let msiMonthly = 0;
  const msi: DebtInsightsResult['msi'] = [];
  for (const debt of debts) {
    const remaining = balanceOf(debt);
    const paid = debt.payments.reduce((s, p) => s + Number(p.amount), 0);
    const isMsi = debt.loanType === LoanType.card_installments;
    add(categoryOf(debt.kind, debt.loanType), { remaining, totalOwed: totalOwedOf(debt), paid });
    for (const p of debt.payments) {
      payments.push({
        date: p.date,
        amount: Number(p.amount),
        bucket: isMsi ? 'msi' : p.isHistorical ? 'historical' : 'counted',
      });
    }
    if (isMsi) {
      msi.push({
        id: debt.id,
        debtId: debt.id,
        name: debt.name,
        accountName: debt.linkedAccountName ?? undefined,
        installmentAmount: Number(debt.installmentAmount ?? 0),
        installmentsTotal: debt.installmentsTotal ?? 0,
        installmentsPaid: debt.recurringExpense?.installmentsPaid ?? 0,
        remaining,
        nextDueDate: remaining > 0 ? (debt.recurringExpense?.nextDueDate ?? undefined) : undefined,
      });
    }
    if (remaining <= 0) continue;
    const monthly = monthlyPaymentOf(debt);
    if (isMsi) msiMonthly += monthly;
    else monthlyPayments += monthly;
    streams.push({
      isMsi,
      remaining,
      schedule: debt.recurringExpense ? debt.schedule : null,
      monthly,
      monthlyRate: debt.interestRateAnnual ? Number(debt.interestRateAnnual) / 100 / 12 : 0,
    });
  }

  for (const plan of plans) {
    const left = Math.max(0, plan.installmentsTotal - plan.installmentsPaid);
    const amount = Number(plan.amount);
    const remaining = cents(amount * left);
    const monthly = plan.active && left > 0 ? monthlyEquivalent(amount, plan.frequency, plan.interval) : 0;
    add('msi', {
      remaining,
      totalOwed: cents(amount * plan.installmentsTotal),
      paid: cents(amount * plan.installmentsPaid),
    });
    if (remaining > 0) {
      msiMonthly += monthly;
      streams.push({ isMsi: true, remaining, schedule: null, monthly, monthlyRate: 0 });
    }
    msi.push({
      id: plan.id,
      name: plan.name,
      accountName: plan.accountName ?? undefined,
      installmentAmount: amount,
      installmentsTotal: plan.installmentsTotal,
      installmentsPaid: plan.installmentsPaid,
      remaining,
      nextDueDate: plan.active ? (plan.nextDueDate ?? undefined) : undefined,
    });
  }
  for (const p of input.msiPaid) payments.push({ date: p.date, amount: p.amount, bucket: 'msi' });

  const debtStreams = streams.filter((s) => !s.isMsi);
  const msiStreams = streams.filter((s) => s.isMsi);
  return {
    byType: [...byType.entries()].map(([type, row]) => ({
      type,
      remaining: cents(row.remaining),
      totalOwed: cents(row.totalOwed),
      paid: cents(row.paid),
      count: row.count,
    })),
    paidByMonth: paidByMonth(window, payments),
    projection: projectBalances(today, input.horizon, streams),
    upcoming: upcomingTotals(today, debtStreams),
    upcomingMsi: upcomingTotals(today, msiStreams),
    monthlyPayments: cents(monthlyPayments),
    msiMonthlyPayments: cents(msiMonthly),
    averageMonthlyIncome: cents(input.income / INCOME_MONTHS),
    msi,
  };
}
