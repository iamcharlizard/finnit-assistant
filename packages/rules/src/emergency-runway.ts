/**
 * Emergency fund: how many months the liquid money covers the essential
 * spending, and what is missing for 3 and 6 months.
 */
import { cents, round1 } from './advisor-math';
import { runwayLevel, type RunwayLevel } from './financial-thresholds';

export interface EmergencyRunway {
  /** The monthly spending measured against (essential, else all). */
  monthlySpend: number;
  /** Null when there is no spending to cover. */
  months: number | null;
  level: RunwayLevel | null;
  targets: { three: number; six: number };
  /** What is missing to reach each target (0 once reached). */
  gap: { three: number; six: number };
}

export function emergencyRunway(input: {
  liquidBalance: number;
  essentialMonthlySpend: number | null;
  monthlyExpenses: number;
}): EmergencyRunway {
  const spend =
    input.essentialMonthlySpend && input.essentialMonthlySpend > 0
      ? input.essentialMonthlySpend
      : Math.max(0, input.monthlyExpenses);
  const liquid = Math.max(0, input.liquidBalance);
  const months = spend > 0 ? round1(liquid / spend) : null;
  const three = cents(spend * 3);
  const six = cents(spend * 6);
  return {
    monthlySpend: cents(spend),
    months,
    level: months === null ? null : runwayLevel(months),
    targets: { three, six },
    gap: {
      three: cents(Math.max(0, three - liquid)),
      six: cents(Math.max(0, six - liquid)),
    },
  };
}
