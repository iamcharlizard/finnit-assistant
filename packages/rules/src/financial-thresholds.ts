/**
 * The fixed lines that turn a figure into a word ("bueno", "alto"): savings
 * rate, debt load, card utilization and emergency runway. Shared by the
 * screens (analytics, debt insights) and the advisor, so both say the same.
 */

export type SavingsRating = 'excellent' | 'good' | 'tight' | 'negative';

/** Savings rate (% of income): 20+ excellent, 10+ good, 0+ tight, else negative. */
export function savingsRating(rate: number): SavingsRating {
  if (rate >= 20) return 'excellent';
  if (rate >= 10) return 'good';
  if (rate >= 0) return 'tight';
  return 'negative';
}

export type LoadLevel = 'low' | 'moderate' | 'high';

/** Debt load (debt payments as % of income): up to 20 low, up to 35 moderate. */
export function loadLevel(percent: number): LoadLevel {
  if (percent <= 20) return 'low';
  if (percent <= 35) return 'moderate';
  return 'high';
}

export type UtilizationLevel = 'low' | 'moderate' | 'high' | 'maxed';

/** Credit card utilization (% of the limit used): up to 30 low, up to 50 moderate, under 90 high. */
export function utilizationLevel(percent: number): UtilizationLevel {
  if (percent <= 30) return 'low';
  if (percent <= 50) return 'moderate';
  if (percent < 90) return 'high';
  return 'maxed';
}

export type RunwayLevel = 'critical' | 'short' | 'fair' | 'solid';

/** Months the liquid money lasts: under 1 critical, under 3 short, under 6 fair, else solid. */
export function runwayLevel(months: number): RunwayLevel {
  if (months < 1) return 'critical';
  if (months < 3) return 'short';
  if (months < 6) return 'fair';
  return 'solid';
}
