/**
 * Day-by-day balance for the coming days from known inflows and outflows:
 * the lowest point and the first day it goes negative.
 */
import { addDaysTo, cents, dayDiff, isDay } from './advisor-math';

export interface CashFlowItem {
  /** `YYYY-MM-DD`; items without a date (personal loans "sin fecha") are ignored. */
  date: string | null | undefined;
  /** Positive amount; the sign comes from the list it is in. */
  amount: number;
  label?: string;
}

export interface CashCrunchDay {
  date: string;
  inflow: number;
  outflow: number;
  /** Balance at the end of the day. */
  balance: number;
}

export interface CashCrunch {
  series: CashCrunchDay[];
  minBalance: number;
  /** First day at the minimum (today when there are no days). */
  minDate: string;
  firstNegativeDate: string | null;
  /** Items left out for lacking a date. */
  undated: number;
  /** The biggest outflows inside the window, largest first (at most 5). */
  largestOutflows: { date: string; amount: number; label?: string }[];
}

/**
 * `days` days starting today. Items dated before today are still due and
 * land on today; items after the window are left out.
 */
export function cashCrunch(input: {
  today: string;
  days: number;
  startBalance: number;
  outflows: CashFlowItem[];
  inflows: CashFlowItem[];
}): CashCrunch {
  const days = Math.max(0, Math.floor(input.days));
  const inflow = new Array<number>(days).fill(0);
  const outflow = new Array<number>(days).fill(0);
  let undated = 0;
  const kept: { date: string; amount: number; label?: string }[] = [];

  const place = (items: CashFlowItem[], into: number[], isOut: boolean) => {
    for (const item of items) {
      if (!isDay(item.date)) {
        undated += 1;
        continue;
      }
      const index = Math.max(0, dayDiff(input.today, item.date));
      if (index >= days) continue;
      const amount = Math.abs(item.amount);
      into[index] = into[index]! + amount;
      if (isOut) {
        kept.push({
          date: addDaysTo(input.today, index),
          amount: cents(amount),
          ...(item.label !== undefined ? { label: item.label } : {}),
        });
      }
    }
  };
  place(input.outflows, outflow, true);
  place(input.inflows, inflow, false);

  let balance = input.startBalance;
  let minBalance = cents(input.startBalance);
  let minDate = input.today;
  let firstNegativeDate: string | null = null;
  const series: CashCrunchDay[] = [];
  for (let i = 0; i < days; i++) {
    const date = addDaysTo(input.today, i);
    balance += inflow[i]! - outflow[i]!;
    const rounded = cents(balance);
    series.push({
      date,
      inflow: cents(inflow[i]!),
      outflow: cents(outflow[i]!),
      balance: rounded,
    });
    if (i === 0 || rounded < minBalance) {
      minBalance = rounded;
      minDate = date;
    }
    if (rounded < 0 && firstNegativeDate === null) firstNegativeDate = date;
  }

  return {
    series,
    minBalance,
    minDate,
    firstNegativeDate,
    undated,
    largestOutflows: kept
      .sort((a, b) => b.amount - a.amount || a.date.localeCompare(b.date))
      .slice(0, 5),
  };
}
