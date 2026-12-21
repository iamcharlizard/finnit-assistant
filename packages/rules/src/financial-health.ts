/**
 * Financial health ("termómetro"): a 0–100 score from seven factors, each
 * scored on fixed piecewise-linear lines, weighted, and capped when there is
 * a payment over 30 days late or the balance projection goes negative.
 * Factors without data are left out and the rest reweighted. Shown on Inicio
 * and by the advisor; the model never computes it.
 */
import type {
  AdvisorValue,
  HealthBlock,
  HealthFactorKey,
  HealthFactorStatus,
  HealthFactorView,
  HealthLevel,
} from './advisor-blocks';
import { HEALTH_FACTORS } from './advisor-blocks';
import { cents, clamp, interpolate, round1 } from './advisor-math';

export interface FinancialHealthInput {
  /** Average monthly income (primary currency). */
  monthlyIncome: number;
  /**
   * The income is a figure the user gave (a simulation), not an average:
   * 0 then means no income (savings and debt-to-income score as the worst),
   * not an unknown one left out.
   */
  incomeIsSet?: boolean;
  /** Average monthly spending, debt payments included. */
  monthlyExpenses: number;
  /** Monthly debt payments (loans, card installments, personal loans). */
  monthlyDebtPayments: number;
  /** Money available now: cash, debit and savings accounts. */
  liquidBalance: number;
  /** Essential spending a month; falls back to `monthlyExpenses` when null or ≤ 0. */
  essentialMonthlySpend?: number | null;
  /** Credit cards' used share of their limits, 0–100+; null without cards or limits. */
  cardUsedPct: number | null;
  /**
   * Overdue payments: missed personal-loan installments and overdue loan or
   * recurring occurrences. Null leaves the factor out.
   */
  overdue: { count: number; amount: number; maxDaysLate: number } | null;
  /** Share of budgets kept this month, 0–1; null without budgets. */
  budgetAdherence: number | null;
  /** Lowest projected balance in the coming weeks; null without a projection. */
  projectedMinBalance: number | null;
  /** The cushion the projection should stay above (e.g. two weeks of spending). */
  bufferAmount: number;
  /** Months of history behind the averages. */
  monthsOfData: number;
  currency: string;
}

export interface HealthFactorResult extends HealthFactorView {
  /** Points this factor adds to the total (score × weight / 100). */
  contribution: number;
}

export type HealthCap = 'overdue_30_days' | 'negative_projection';

export interface FinancialHealthResult {
  score: number;
  level: HealthLevel;
  confidence: 'low' | 'normal';
  currency: string;
  factors: HealthFactorResult[];
  missing: HealthFactorKey[];
  /** Why the score was held at `fragile` or below. */
  caps: HealthCap[];
}

export const HEALTH_WEIGHTS: Record<HealthFactorKey, number> = {
  savingsRate: 20,
  debtToIncome: 20,
  emergencyFund: 20,
  overduePayments: 15,
  cashCrunch: 10,
  cardUtilization: 10,
  budgetAdherence: 5,
};

/** Highest score a capped health may have (top of `fragile`). */
export const HEALTH_CAP_SCORE = 49;

/** Score → level: 0–34 critical, 35–49 fragile, 50–64 stable, 65–79 healthy, 80+ solid. */
export function healthLevel(score: number): HealthLevel {
  if (score >= 80) return 'solid';
  if (score >= 65) return 'healthy';
  if (score >= 50) return 'stable';
  if (score >= 35) return 'fragile';
  return 'critical';
}

type Line = readonly (readonly [number, number])[];

const SAVINGS_LINE: Line = [
  [-10, 0],
  [0, 35],
  [10, 70],
  [20, 100],
];
const DTI_LINE: Line = [
  [20, 100],
  [35, 60],
  [50, 0],
];
const EMERGENCY_LINE: Line = [
  [0, 0],
  [1, 30],
  [3, 70],
  [6, 100],
];
const CARD_LINE: Line = [
  [30, 100],
  [50, 60],
  [90, 0],
];

/** One factor before weighting: its figure, how it scores, and how to move it. */
interface FactorState {
  key: HealthFactorKey;
  value: AdvisorValue | null;
  /** Raw (unrounded) score, null when missing. */
  score: number | null;
  /** The next target that raises the score, and its score there. */
  next: { target: AdvisorValue; score: number } | null;
}

/** First breakpoint, in the improving direction, that scores above `score`. */
function nextBreakpoint(
  x: number,
  line: Line,
  higherIsBetter: boolean,
): { x: number; y: number } | null {
  const score = interpolate(x, line);
  const points = higherIsBetter ? line : [...line].reverse();
  for (const [px, py] of points) {
    const ahead = higherIsBetter ? px > x : px < x;
    if (ahead && py > score) return { x: px, y: py };
  }
  return null;
}

const percent = (value: number): AdvisorValue => ({ kind: 'percent', value });
const months = (value: number): AdvisorValue => ({
  kind: 'number',
  value,
  unit: 'months',
});

function factorStates(input: FinancialHealthInput): FactorState[] {
  const income = input.monthlyIncome;
  const money = (amount: number): AdvisorValue => ({
    kind: 'money',
    amount: cents(amount),
    currency: input.currency,
  });
  const lineFactor = (
    key: HealthFactorKey,
    x: number | null,
    line: Line,
    higherIsBetter: boolean,
    asValue: (x: number) => AdvisorValue,
  ): FactorState => {
    if (x === null || !Number.isFinite(x)) {
      return { key, value: null, score: null, next: null };
    }
    const next = nextBreakpoint(x, line, higherIsBetter);
    return {
      key,
      value: asValue(round1(x)),
      score: interpolate(x, line),
      next: next ? { target: asValue(next.x), score: next.y } : null,
    };
  };

  // Spending or debt payments with a stated income of 0: the bottom of the line.
  const noIncome = income <= 0 && input.incomeIsSet === true;
  const savingsRate =
    income > 0
      ? ((income - input.monthlyExpenses) / income) * 100
      : noIncome && input.monthlyExpenses > 0
        ? -100
        : null;
  const dti =
    income > 0
      ? (input.monthlyDebtPayments / income) * 100
      : noIncome && input.monthlyDebtPayments > 0
        ? 100
        : null;
  const essential =
    input.essentialMonthlySpend && input.essentialMonthlySpend > 0
      ? input.essentialMonthlySpend
      : input.monthlyExpenses;
  const emergency =
    essential > 0 ? Math.max(0, input.liquidBalance) / essential : null;

  const overdue: FactorState = (() => {
    const o = input.overdue;
    if (!o)
      return { key: 'overduePayments', value: null, score: null, next: null };
    const count = Math.max(0, Math.round(o.count));
    const score =
      count === 0
        ? 100
        : o.maxDaysLate > 30
          ? 0
          : Math.max(0, 100 - 25 * count);
    return {
      key: 'overduePayments',
      value: { kind: 'number', value: count, unit: 'count' },
      score,
      next:
        score < 100
          ? { target: { kind: 'number', value: 0, unit: 'count' }, score: 100 }
          : null,
    };
  })();

  const cashCrunch: FactorState = (() => {
    const min = input.projectedMinBalance;
    if (min === null || !Number.isFinite(min)) {
      return { key: 'cashCrunch', value: null, score: null, next: null };
    }
    const buffer = Math.max(0, input.bufferAmount);
    const score = min >= buffer ? 100 : min < 0 ? 0 : 50 + (50 * min) / buffer;
    const next =
      score >= 100
        ? null
        : min < 0 && buffer > 0
          ? { target: money(0), score: 50 }
          : { target: money(buffer), score: 100 };
    return { key: 'cashCrunch', value: money(min), score, next };
  })();

  const budget: FactorState = (() => {
    const a = input.budgetAdherence;
    if (a === null || !Number.isFinite(a)) {
      return { key: 'budgetAdherence', value: null, score: null, next: null };
    }
    const score = clamp(a, 0, 1) * 100;
    return {
      key: 'budgetAdherence',
      value: percent(round1(score)),
      score,
      next: score < 100 ? { target: percent(100), score: 100 } : null,
    };
  })();

  return [
    lineFactor('savingsRate', savingsRate, SAVINGS_LINE, true, percent),
    lineFactor('debtToIncome', dti, DTI_LINE, false, percent),
    lineFactor('emergencyFund', emergency, EMERGENCY_LINE, true, months),
    overdue,
    cashCrunch,
    lineFactor('cardUtilization', input.cardUsedPct, CARD_LINE, false, percent),
    budget,
  ];
}

/** Integer weights that add up to 100 (largest remainder). */
function roundedWeights(exact: number[]): number[] {
  const floors = exact.map(Math.floor);
  let left =
    Math.round(exact.reduce((s, w) => s + w, 0)) -
    floors.reduce((s, w) => s + w, 0);
  const order = exact
    .map((w, i) => ({ i, rest: w - Math.floor(w) }))
    .sort((a, b) => b.rest - a.rest || a.i - b.i);
  for (const { i } of order) {
    if (left <= 0) break;
    floors[i]! += 1;
    left -= 1;
  }
  return floors;
}

function capsOf(input: FinancialHealthInput): HealthCap[] {
  const caps: HealthCap[] = [];
  if (
    input.overdue &&
    input.overdue.count > 0 &&
    input.overdue.maxDaysLate > 30
  ) {
    caps.push('overdue_30_days');
  }
  if (input.projectedMinBalance !== null && input.projectedMinBalance < 0) {
    caps.push('negative_projection');
  }
  return caps;
}

/** Weighted total of raw scores (null = missing), before caps. */
function weightedTotal(scores: (number | null)[]): number {
  let weight = 0;
  let sum = 0;
  HEALTH_FACTORS.forEach((key, i) => {
    const score = scores[i];
    if (score === null || score === undefined) return;
    weight += HEALTH_WEIGHTS[key];
    sum += score * HEALTH_WEIGHTS[key];
  });
  return weight > 0 ? sum / weight : 0;
}

const finalScore = (total: number, capped: boolean) => {
  const score = Math.round(total);
  return capped ? Math.min(score, HEALTH_CAP_SCORE) : score;
};

const statusOf = (score: number): HealthFactorStatus =>
  score >= 70 ? 'good' : score >= 40 ? 'fair' : 'poor';

export function financialHealth(
  input: FinancialHealthInput,
): FinancialHealthResult {
  const states = factorStates(input);
  const caps = capsOf(input);
  const scores = states.map((s) => s.score);
  const score = finalScore(weightedTotal(scores), caps.length > 0);

  const present = HEALTH_FACTORS.map((key, i) =>
    scores[i] === null ? 0 : HEALTH_WEIGHTS[key],
  );
  const presentTotal = present.reduce((s, w) => s + w, 0);
  const exactWeights = present.map((w) =>
    presentTotal > 0 ? (w * 100) / presentTotal : 0,
  );
  const weights = roundedWeights(exactWeights);

  const factors = states.map((state, i): HealthFactorResult => {
    if (state.score === null) {
      return {
        key: state.key,
        value: null,
        score: 0,
        weight: 0,
        status: 'missing',
        contribution: 0,
      };
    }
    const factor: HealthFactorResult = {
      key: state.key,
      value: state.value,
      score: Math.round(state.score),
      weight: weights[i]!,
      status: statusOf(state.score),
      contribution: cents((state.score * exactWeights[i]!) / 100),
    };
    if (state.next) {
      // The points the total would really gain, caps included: clearing an
      // overdue payment or a negative projection may also lift a cap.
      const nextScores = [...scores];
      nextScores[i] = state.next.score;
      const nextCaps = capsOf(withFactorFixed(input, state.key));
      const gain =
        finalScore(weightedTotal(nextScores), nextCaps.length > 0) - score;
      factor.lever = { target: state.next.target, points: Math.max(0, gain) };
    }
    return factor;
  });

  return {
    score,
    level: healthLevel(score),
    confidence: input.monthsOfData < 2 ? 'low' : 'normal',
    currency: input.currency,
    factors,
    missing: states.filter((s) => s.score === null).map((s) => s.key),
    caps,
  };
}

/** The input as if the factor's lever were reached (only matters for caps). */
function withFactorFixed(
  input: FinancialHealthInput,
  key: HealthFactorKey,
): FinancialHealthInput {
  if (key === 'overduePayments') {
    return { ...input, overdue: { count: 0, amount: 0, maxDaysLate: 0 } };
  }
  if (key === 'cashCrunch' && input.projectedMinBalance !== null) {
    return {
      ...input,
      projectedMinBalance: Math.max(0, input.projectedMinBalance),
    };
  }
  return input;
}

/** The thermometer as an advisor block. */
export function healthBlock(
  result: FinancialHealthResult,
  id: string,
): HealthBlock {
  return {
    id,
    kind: 'health',
    score: result.score,
    level: result.level,
    confidence: result.confidence,
    factors: result.factors.map(
      (f): HealthFactorView => ({
        key: f.key,
        value: f.value,
        score: f.score,
        weight: f.weight,
        status: f.status,
        ...(f.lever ? { lever: f.lever } : {}),
      }),
    ),
  };
}
