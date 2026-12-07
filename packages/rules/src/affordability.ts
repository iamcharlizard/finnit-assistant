/**
 * "¿Me alcanza?": a purchase (one-off, a new recurring expense, a loan or
 * months without interest) against the next 12 months of the user's money,
 * before and after, with a verdict by fixed rules.
 */
import type { AffordabilityVerdict, HealthLevel } from './advisor-blocks';
import { HEALTH_LEVELS } from './advisor-blocks';
import {
  addMonthsTo,
  cents,
  isDay,
  monthDiff,
  monthOf,
  round1,
} from './advisor-math';
import { financialHealth, type FinancialHealthInput } from './financial-health';
import { frenchPayment, periodicRate } from './loan-math';

export const AFFORDABILITY_MONTHS = 12;
/** Savings rate (%) under which a purchase is `tight`. */
export const TIGHT_SAVINGS_RATE = 10;
/** Debt-to-income (%) over which a purchase is `risky`. */
export const RISKY_DEBT_TO_INCOME = 35;

export type PurchaseKind = 'one_off' | 'recurring' | 'loan' | 'msi';

export interface Purchase {
  kind: PurchaseKind;
  /** One-off price, the recurring charge, the amount financed or the MSI price. */
  amount: number;
  /** `YYYY-MM-DD` of the purchase or the first charge (before today = today). */
  date: string;
  /** Loan or MSI installments (default 12). */
  months?: number;
  /** Loan yearly rate, % (default 0). */
  annualRate?: number;
  /** Recurring: charges a month (weekly ≈ 4.33; default 1). */
  frequencyMonthly?: number;
}

export interface AffordabilityBaseline {
  monthlyIncome: number;
  /** Average monthly spending, debt payments included. */
  monthlyExpenses: number;
  monthlyDebtPayments: number;
  liquidBalance: number;
  /** Essential monthly spending (falls back to `monthlyExpenses`). */
  essentialMonthlySpend?: number | null;
  currency: string;
}

export interface AffordabilitySide {
  minBalance: number;
  /** `YYYY-MM` of the first month that ends below zero. */
  firstNegativeMonth: string | null;
  /** Null without income. */
  savingsRate: number | null;
  debtToIncome: number | null;
  /** Months the liquid money covers the essential spending; null without spending. */
  runwayMonths: number | null;
  health: { score: number; level: HealthLevel } | null;
}

export type AffordabilityReason =
  | 'negative_balance'
  | 'health_drops'
  | 'high_debt_load'
  | 'thin_cushion'
  | 'low_savings'
  | 'no_income'
  | 'fits';

export interface Affordability {
  currency: string;
  projection: { month: string; before: number; after: number }[];
  before: AffordabilitySide;
  after: AffordabilitySide;
  cost: {
    /** Paid at once (one-off). */
    upfront: number;
    /** Each month from the first charge (recurring, loan or MSI installment). */
    monthly: number;
    /** Installments; null for one-off and recurring. */
    months: number | null;
    /** Everything paid: one-off price, installments × months, or 12 months of a recurring one. */
    total: number;
    /** Loan interest (0 otherwise). */
    interest: number;
  };
  verdict: AffordabilityVerdict;
  /** Every rule that fired, worst first (`fits` when none). */
  reasons: AffordabilityReason[];
}

/** Monthly outflows of the purchase by month index (0 = today's month), and its cost. */
function purchasePlan(purchase: Purchase, today: string) {
  const start = Math.max(
    0,
    monthDiff(
      monthOf(today),
      monthOf(isDay(purchase.date) ? purchase.date : today),
    ),
  );
  const amount = Math.max(0, purchase.amount);
  const outflows = new Array<number>(AFFORDABILITY_MONTHS).fill(0);
  const add = (index: number, value: number) => {
    if (index < AFFORDABILITY_MONTHS)
      outflows[index] = outflows[index]! + value;
  };

  if (purchase.kind === 'one_off') {
    add(start, amount);
    return {
      outflows,
      steadyExpense: 0,
      steadyDebt: 0,
      cost: {
        upfront: cents(amount),
        monthly: 0,
        months: null,
        total: cents(amount),
        interest: 0,
      },
    };
  }
  if (purchase.kind === 'recurring') {
    const monthly = amount * Math.max(0, purchase.frequencyMonthly ?? 1);
    for (let i = start; i < AFFORDABILITY_MONTHS; i++) add(i, monthly);
    return {
      outflows,
      steadyExpense: monthly,
      steadyDebt: 0,
      cost: {
        upfront: 0,
        monthly: cents(monthly),
        months: null,
        total: cents(monthly * 12),
        interest: 0,
      },
    };
  }
  // Loan or MSI: installments from the month after the purchase.
  const months = Math.max(1, Math.floor(purchase.months ?? 12));
  const payment =
    purchase.kind === 'loan'
      ? frenchPayment(
          amount,
          periodicRate(purchase.annualRate ?? 0, 'monthly'),
          months,
        )
      : amount / months;
  for (let n = 1; n <= months; n++) add(start + n, payment);
  const total = cents(payment * months);
  return {
    outflows,
    steadyExpense: payment,
    steadyDebt: payment,
    cost: {
      upfront: 0,
      monthly: cents(payment),
      months,
      total,
      interest: purchase.kind === 'loan' ? cents(total - amount) : 0,
    },
  };
}

export function affordability(input: {
  today: string;
  baseline: AffordabilityBaseline;
  /** Known outflows on top of the average spending (an annual insurance…). */
  scheduled?: { date: string | null; amount: number }[];
  /** For the health score before and after; without it `health` is null. */
  healthInput?: FinancialHealthInput;
  purchase: Purchase;
}): Affordability {
  const { today, baseline, purchase } = input;
  const thisMonth = monthOf(today);
  const plan = purchasePlan(purchase, today);

  const scheduled = new Array<number>(AFFORDABILITY_MONTHS).fill(0);
  for (const item of input.scheduled ?? []) {
    if (!isDay(item.date)) continue;
    const index = Math.max(0, monthDiff(thisMonth, monthOf(item.date)));
    if (index < AFFORDABILITY_MONTHS)
      scheduled[index] = scheduled[index]! + Math.abs(item.amount);
  }

  const net = baseline.monthlyIncome - baseline.monthlyExpenses;
  const projection: Affordability['projection'] = [];
  let before = baseline.liquidBalance;
  let after = baseline.liquidBalance;
  for (let i = 0; i < AFFORDABILITY_MONTHS; i++) {
    before += net - scheduled[i]!;
    after += net - scheduled[i]! - plan.outflows[i]!;
    projection.push({
      month: addMonthsTo(thisMonth, i),
      before: cents(before),
      after: cents(after),
    });
  }

  const essential =
    baseline.essentialMonthlySpend && baseline.essentialMonthlySpend > 0
      ? baseline.essentialMonthlySpend
      : Math.max(0, baseline.monthlyExpenses);
  const income = baseline.monthlyIncome;

  const side = (which: 'before' | 'after'): AffordabilitySide => {
    const isAfter = which === 'after';
    const balances = projection.map((p) => p[which]);
    const minBalance = Math.min(...balances);
    const negative = projection.find((p) => p[which] < 0);
    const expenses =
      baseline.monthlyExpenses + (isAfter ? plan.steadyExpense : 0);
    const debt = baseline.monthlyDebtPayments + (isAfter ? plan.steadyDebt : 0);
    const liquid = baseline.liquidBalance - (isAfter ? plan.cost.upfront : 0);
    const spend = essential + (isAfter ? plan.steadyExpense : 0);
    let health: AffordabilitySide['health'] = null;
    if (input.healthInput) {
      const h = input.healthInput;
      const drop = isAfter
        ? Math.min(...projection.map((p) => p.before)) - minBalance
        : 0;
      const result = financialHealth({
        ...h,
        monthlyExpenses: h.monthlyExpenses + (isAfter ? plan.steadyExpense : 0),
        monthlyDebtPayments:
          h.monthlyDebtPayments + (isAfter ? plan.steadyDebt : 0),
        liquidBalance: h.liquidBalance - (isAfter ? plan.cost.upfront : 0),
        projectedMinBalance:
          h.projectedMinBalance === null ? null : h.projectedMinBalance - drop,
      });
      health = { score: result.score, level: result.level };
    }
    return {
      minBalance: cents(minBalance),
      firstNegativeMonth: negative?.month ?? null,
      savingsRate:
        income > 0 ? round1(((income - expenses) / income) * 100) : null,
      debtToIncome: income > 0 ? round1((debt / income) * 100) : null,
      runwayMonths: spend > 0 ? round1(Math.max(0, liquid) / spend) : null,
      health,
    };
  };

  const beforeSide = side('before');
  const afterSide = side('after');

  const reasons: AffordabilityReason[] = [];
  if (afterSide.minBalance < 0) reasons.push('negative_balance');
  const rank = (level: HealthLevel) => HEALTH_LEVELS.indexOf(level);
  if (
    beforeSide.health &&
    afterSide.health &&
    rank(afterSide.health.level) < rank(beforeSide.health.level)
  ) {
    reasons.push('health_drops');
  }
  if (
    afterSide.debtToIncome !== null &&
    afterSide.debtToIncome > RISKY_DEBT_TO_INCOME
  ) {
    reasons.push('high_debt_load');
  }
  if (afterSide.minBalance >= 0 && afterSide.minBalance < essential) {
    reasons.push('thin_cushion');
  }
  if (afterSide.savingsRate === null) reasons.push('no_income');
  else if (afterSide.savingsRate < TIGHT_SAVINGS_RATE)
    reasons.push('low_savings');

  const verdict: AffordabilityVerdict = reasons.includes('negative_balance')
    ? 'not_affordable'
    : reasons.some(
          (r) =>
            r === 'health_drops' ||
            r === 'high_debt_load' ||
            r === 'thin_cushion',
        )
      ? 'risky'
      : reasons.length > 0
        ? 'tight'
        : 'comfortable';

  return {
    currency: baseline.currency,
    projection,
    before: beforeSide,
    after: afterSide,
    cost: plan.cost,
    verdict,
    reasons: reasons.length > 0 ? reasons : ['fits'],
  };
}
