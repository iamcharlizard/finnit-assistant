/**
 * Whether a savings goal is reachable by its date: what it needs a month,
 * how long the current pace takes, and a status.
 */
import { addMonthsTo, cents, monthOf } from './advisor-math';

export type GoalStatus =
  | 'reached'
  | 'on_track'
  /** Reachable only by putting in (more of) the monthly surplus: the planned contribution falls short or there is none. */
  | 'stretch'
  | 'off_track'
  | 'overdue'
  /** No date, no contribution and no surplus. */
  | 'no_pace';

export interface GoalFeasibility {
  remaining: number;
  /** Whole months left until the due date (at least 1 while not past); null without a date. */
  monthsLeft: number | null;
  /** Needed a month to arrive on time; null without a date or when past. */
  neededMonthly: number | null;
  /** The monthly amount the projection uses (contribution, else surplus); 0 if none. */
  pace: number;
  /** Months at that pace; null without a pace. */
  monthsAtPace: number | null;
  /** `YYYY-MM` of the last contribution at that pace (the first one is this month). */
  projectedMonth: string | null;
  /** Null when it can't be judged (no date and no pace). */
  feasible: boolean | null;
  status: GoalStatus;
}

/**
 * Monthly contributions that fit from `from` to `to` (`YYYY-MM-DD`), one on
 * today's day of each month, at least 1: Dec 7 → Mar 5 is 3, → Mar 10 is 4.
 */
function monthsUntil(from: string, to: string): number {
  const [fy, fm, fd] = from.split('-').map(Number) as [number, number, number];
  const [ty, tm, td] = to.split('-').map(Number) as [number, number, number];
  return Math.max(1, (ty - fy) * 12 + (tm - fm) + (td > fd ? 1 : 0));
}

export function goalFeasibility(input: {
  today: string;
  target: number;
  saved: number;
  dueDate: string | null;
  /** What the user plans to put in a month. */
  monthlyContribution?: number | null;
  /** Income minus spending a month. */
  monthlySurplus: number;
}): GoalFeasibility {
  const remaining = cents(Math.max(0, input.target - input.saved));
  const surplus = Math.max(0, input.monthlySurplus);
  const contribution = Math.max(0, input.monthlyContribution ?? 0);
  const pace = cents(contribution > 0 ? contribution : surplus);
  const monthsAtPace =
    remaining === 0 ? 0 : pace > 0 ? Math.ceil(remaining / pace) : null;
  const projectedMonth =
    monthsAtPace === null
      ? null
      : addMonthsTo(monthOf(input.today), Math.max(0, monthsAtPace - 1));

  const base = { remaining, pace, monthsAtPace, projectedMonth };
  if (remaining === 0) {
    return {
      ...base,
      monthsLeft: !input.dueDate
        ? null
        : input.dueDate < input.today
          ? 0
          : monthsUntil(input.today, input.dueDate),
      neededMonthly: input.dueDate ? 0 : null,
      feasible: true,
      status: 'reached',
    };
  }
  if (input.dueDate && input.dueDate < input.today) {
    return {
      ...base,
      monthsLeft: 0,
      neededMonthly: null,
      feasible: false,
      status: 'overdue',
    };
  }
  if (!input.dueDate) {
    const feasible = pace > 0 ? true : null;
    return {
      ...base,
      monthsLeft: null,
      neededMonthly: null,
      feasible,
      status:
        pace > 0 ? (contribution > 0 ? 'on_track' : 'stretch') : 'no_pace',
    };
  }
  const monthsLeft = monthsUntil(input.today, input.dueDate);
  const needed = cents(remaining / monthsLeft);
  const status: GoalStatus =
    contribution > 0 && contribution >= needed
      ? 'on_track'
      : surplus >= needed
        ? 'stretch'
        : 'off_track';
  return {
    ...base,
    monthsLeft,
    neededMonthly: needed,
    feasible: status !== 'off_track',
    status,
  };
}
