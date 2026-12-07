/**
 * Paying off several debts together: the month-by-month simulation behind
 * the API's `payoffStrategy` and the advisor's avalanche / snowball
 * comparison.
 */
import { addMonthsTo, cents } from './advisor-math';

/** A debt as the payoff simulation sees it. */
export interface PayoffDebt {
  id: string;
  balance: number;
  minPayment: number;
  /** Monthly rate as a fraction (24% a year → 0.02). */
  monthlyRate: number;
}

export interface PayoffResult {
  id: string;
  /** Months until paid off; null when it never is (within the limit). */
  months: number | null;
  totalInterest: number;
}

/** 50 years: beyond this a plan is "never" for practical purposes. */
export const PAYOFF_MAX_MONTHS = 600;

interface PayoffRun {
  results: PayoffResult[];
  /** Total balance at the start (index 0) and after each simulated month. */
  totals: number[];
}

function runPayoff(debts: PayoffDebt[], extraPayment: number): PayoffRun {
  const balances = debts.map((d) => cents(d.balance));
  const interest = debts.map(() => 0);
  const months: (number | null)[] = balances.map((b) => (b > 0 ? null : 0));
  const budget = cents(
    debts.reduce((sum, d) => sum + Math.max(0, d.minPayment), 0) +
      Math.max(0, extraPayment),
  );
  const total = () => cents(balances.reduce((s, b) => s + Math.max(0, b), 0));
  const open = () => balances.some((b) => b > 0);
  const totals = [total()];

  for (let month = 1; month <= PAYOFF_MAX_MONTHS && open(); month++) {
    if (budget <= 0) break; // nothing is ever paid
    let available = budget;

    debts.forEach((debt, i) => {
      if (balances[i]! <= 0) return;
      const charge = cents(balances[i]! * debt.monthlyRate);
      balances[i] = cents(balances[i]! + charge);
      interest[i] = cents(interest[i]! + charge);
    });
    debts.forEach((debt, i) => {
      if (balances[i]! <= 0) return;
      const pay = Math.min(balances[i]!, Math.max(0, debt.minPayment));
      balances[i] = cents(balances[i]! - pay);
      available = cents(available - pay);
    });
    for (let i = 0; i < debts.length && available > 0; i++) {
      if (balances[i]! <= 0) continue;
      const pay = Math.min(balances[i]!, available);
      balances[i] = cents(balances[i]! - pay);
      available = cents(available - pay);
    }
    balances.forEach((balance, i) => {
      if (balance <= 0 && months[i] === null) months[i] = month;
    });
    totals.push(total());
  }

  return {
    results: debts.map((debt, i) => ({
      id: debt.id,
      months: months[i] ?? null,
      totalInterest: interest[i] ?? 0,
    })),
    totals,
  };
}

/**
 * Month by month payoff of several debts paid together, in priority order.
 * Each month every open debt accrues its interest and gets its minimum
 * payment; what is left of the monthly budget (the extra payment plus the
 * minimums of debts already paid off) goes to the first open debt in the
 * order, and on to the next when that one is paid off. The budget stays the
 * same every month (sum of minimums + extra), so paid-off minimums roll
 * over: the snowball/avalanche effect.
 */
export function simulatePayoff(
  debts: PayoffDebt[],
  extraPayment: number,
): PayoffResult[] {
  return runPayoff(debts, extraPayment).results;
}

export type PayoffStrategy = 'avalanche' | 'snowball';

/**
 * The order a strategy pays debts in. Avalanche: highest rate first (ties:
 * smaller balance). Snowball: smallest balance first (ties: higher rate).
 * Debts already paid off keep their place at the end; equal debts keep
 * their input order.
 */
export function orderForStrategy<T extends PayoffDebt>(
  debts: readonly T[],
  strategy: PayoffStrategy,
): T[] {
  return debts
    .map((debt, index) => ({ debt, index }))
    .sort((a, b) => {
      const paidA = a.debt.balance > 0 ? 0 : 1;
      const paidB = b.debt.balance > 0 ? 0 : 1;
      if (paidA !== paidB) return paidA - paidB;
      const byRate = b.debt.monthlyRate - a.debt.monthlyRate;
      const byBalance = a.debt.balance - b.debt.balance;
      const primary = strategy === 'avalanche' ? byRate : byBalance;
      const secondary = strategy === 'avalanche' ? byBalance : byRate;
      return primary || secondary || a.index - b.index;
    })
    .map(({ debt }) => debt);
}

export interface PayoffSeriesPoint {
  /** Months from now (0 = today's balance). */
  index: number;
  /** `YYYY-MM` when `startMonth` was given, else null. */
  month: string | null;
  /** Total owed across the debts. */
  balance: number;
}

export interface PayoffPlan {
  /** Debt ids in the order they are prioritized. */
  order: string[];
  /** Months until every debt is paid; null when one never is. */
  months: number | null;
  totalInterest: number;
  debts: {
    id: string;
    months: number | null;
    totalInterest: number;
    /** `YYYY-MM` of the last payment (needs `startMonth`); null when never. */
    payoffMonth: string | null;
  }[];
  series: PayoffSeriesPoint[];
}

export interface PayoffComparison {
  /** Only each debt's own minimum payment, no extra and no roll-over. */
  baseline: PayoffPlan;
  avalanche: PayoffPlan;
  snowball: PayoffPlan;
  /** Less interest wins; then fewer months; ties go to avalanche. */
  best: PayoffStrategy;
  /**
   * Interest saved against the baseline; null when either never ends (the
   * baseline's interest is then cut at PAYOFF_MAX_MONTHS, or is 0 when
   * nothing is ever paid, so a difference would mean nothing).
   */
  interestSaved: Record<PayoffStrategy, number | null>;
  /** Months saved against the baseline; null when either never ends. */
  monthsSaved: Record<PayoffStrategy, number | null>;
  /**
   * Ids of open debts whose minimum payment doesn't cover their monthly
   * interest (a 0 minimum included): on minimums alone they never go down.
   */
  nonAmortizing: string[];
}

/**
 * True when an open debt's minimum payment doesn't cover the interest of
 * its first month (a 0 minimum included): paying only that, the balance
 * never goes down.
 */
export function isNonAmortizing(debt: PayoffDebt): boolean {
  const balance = cents(debt.balance);
  if (balance <= 0) return false;
  const interest = cents(balance * Math.max(0, debt.monthlyRate));
  return Math.max(0, debt.minPayment) <= interest;
}

function planOf(
  debts: PayoffDebt[],
  results: PayoffResult[],
  totals: number[],
  startMonth: string | undefined,
): PayoffPlan {
  // Month 1 is the first payment: with `startMonth` = the month of that
  // first payment, month n is startMonth + n − 1.
  const monthAt = (index: number) =>
    startMonth ? addMonthsTo(startMonth, index - 1) : null;
  const allMonths = results.map((r) => r.months);
  const months = allMonths.some((m) => m === null)
    ? null
    : Math.max(0, ...(allMonths as number[]));
  return {
    order: debts.map((d) => d.id),
    months,
    totalInterest: cents(results.reduce((s, r) => s + r.totalInterest, 0)),
    debts: results.map((r) => ({
      id: r.id,
      months: r.months,
      totalInterest: r.totalInterest,
      payoffMonth:
        r.months === null || r.months === 0 ? null : monthAt(r.months),
    })),
    series: totals.map((balance, index) => ({
      index,
      month: startMonth ? addMonthsTo(startMonth, index - 1) : null,
      balance,
    })),
  };
}

/** Each debt alone on its own minimum (what happens without a plan). */
function baselineOf(debts: PayoffDebt[], startMonth: string | undefined) {
  const runs = debts.map((d) => runPayoff([d], 0));
  const length = Math.max(1, ...runs.map((r) => r.totals.length));
  const totals = Array.from({ length }, (_, i) =>
    cents(runs.reduce((s, r) => s + (r.totals[i] ?? 0), 0)),
  );
  return planOf(
    debts,
    runs.map((r) => r.results[0]!),
    totals,
    startMonth,
  );
}

/**
 * Avalanche against snowball with `extraMonthly` on top of the minimums, and
 * the baseline of paying only minimums. `startMonth` (`YYYY-MM`, the month of
 * the first payment) dates the series and payoff months.
 */
export function comparePayoff(input: {
  debts: PayoffDebt[];
  extraMonthly: number;
  startMonth?: string;
}): PayoffComparison {
  const { debts, extraMonthly, startMonth } = input;
  const plan = (strategy: PayoffStrategy) => {
    const ordered = orderForStrategy(debts, strategy);
    const run = runPayoff(ordered, extraMonthly);
    return planOf(ordered, run.results, run.totals, startMonth);
  };
  const baseline = baselineOf(debts, startMonth);
  const avalanche = plan('avalanche');
  const snowball = plan('snowball');
  const months = (p: PayoffPlan) => p.months ?? Number.POSITIVE_INFINITY;
  const best: PayoffStrategy =
    snowball.totalInterest < avalanche.totalInterest ||
    (snowball.totalInterest === avalanche.totalInterest &&
      months(snowball) < months(avalanche))
      ? 'snowball'
      : 'avalanche';
  const saved = (p: PayoffPlan) =>
    p.months === null || baseline.months === null
      ? null
      : baseline.months - p.months;
  const interestSaved = (p: PayoffPlan) =>
    p.months === null || baseline.months === null
      ? null
      : cents(baseline.totalInterest - p.totalInterest);
  return {
    baseline,
    avalanche,
    snowball,
    best,
    interestSaved: {
      avalanche: interestSaved(avalanche),
      snowball: interestSaved(snowball),
    },
    monthsSaved: { avalanche: saved(avalanche), snowball: saved(snowball) },
    nonAmortizing: debts.filter(isNonAmortizing).map((d) => d.id),
  };
}
