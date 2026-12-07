/**
 * Unusual spending by category: this month against the average of the
 * previous ones, flagged when it moves past fixed percent and z-score lines.
 */
import { cents, round1 } from './advisor-math';

export interface CategorySpending {
  key: string;
  /** Spent this month (positive). */
  current: number;
  /** Spent in each previous month (positive), any order. */
  previous: number[];
}

export type AnomalyFlag = 'spike' | 'drop' | 'new';

export interface SpendingAnomaly {
  key: string;
  current: number;
  average: number;
  stdDev: number;
  /** % change against the average; null when the average is 0. */
  changePct: number | null;
  /** Null when the previous months don't vary (or there are none). */
  zScore: number | null;
  /** Current − average. */
  difference: number;
  /** Enough previous months to judge (`minMonths`). */
  enoughHistory: boolean;
  flag: AnomalyFlag | null;
}

export interface AnomalyOptions {
  /** Previous months needed to flag anything (default 3). */
  minMonths?: number;
  /** % change that counts as unusual (default 30). */
  percentThreshold?: number;
  /** z-score that counts as unusual (default 2); ignored when the history doesn't vary. */
  zThreshold?: number;
  /** Ignore changes smaller than this amount (default 0). */
  minAmount?: number;
}

/**
 * One entry per category; flagged ones first (largest difference first), then
 * the rest by key.
 */
export function spendingAnomalies(
  categories: CategorySpending[],
  options: AnomalyOptions = {},
): SpendingAnomaly[] {
  const minMonths = options.minMonths ?? 3;
  const pct = options.percentThreshold ?? 30;
  const z = options.zThreshold ?? 2;
  const minAmount = options.minAmount ?? 0;

  const rows = categories.map((c): SpendingAnomaly => {
    const n = c.previous.length;
    const average = n > 0 ? c.previous.reduce((s, v) => s + v, 0) / n : 0;
    const variance =
      n > 0 ? c.previous.reduce((s, v) => s + (v - average) ** 2, 0) / n : 0;
    const stdDev = Math.sqrt(variance);
    const difference = c.current - average;
    const changePct = average > 0 ? (difference / average) * 100 : null;
    const zScore = stdDev > 0 ? difference / stdDev : null;
    const enoughHistory = n >= minMonths;
    const bigEnough = Math.abs(difference) >= minAmount;

    let flag: AnomalyFlag | null = null;
    if (enoughHistory && bigEnough) {
      if (average === 0) {
        if (c.current > 0) flag = 'new';
      } else {
        const zOk = (sign: 1 | -1) => zScore === null || zScore * sign >= z;
        if (changePct! >= pct && zOk(1)) flag = 'spike';
        else if (changePct! <= -pct && zOk(-1)) flag = 'drop';
      }
    }
    return {
      key: c.key,
      current: cents(c.current),
      average: cents(average),
      stdDev: cents(stdDev),
      changePct: changePct === null ? null : round1(changePct),
      zScore: zScore === null ? null : Math.round(zScore * 100) / 100 || 0,
      difference: cents(difference),
      enoughHistory,
      flag,
    };
  });

  return rows.sort(
    (a, b) =>
      Number(b.flag !== null) - Number(a.flag !== null) ||
      (a.flag !== null ? Math.abs(b.difference) - Math.abs(a.difference) : 0) ||
      a.key.localeCompare(b.key),
  );
}
