/**
 * Price changes of recurring expenses (a subscription that went up): the
 * latest change in what each one was charged, from its occurrences.
 */
import { cents, round1 } from './advisor-math';

export interface PricedOccurrence {
  /** `YYYY-MM-DD`. */
  date: string;
  amount: number;
}

export interface PriceChange {
  id: string;
  /** Amount before the latest change. */
  from: number;
  /** Amount now. */
  to: number;
  difference: number;
  changePct: number;
  direction: 'up' | 'down';
  /** First occurrence charged the new amount. */
  since: string;
  /** Last occurrence charged the old amount. */
  lastAtOldPrice: string;
  /** Against the first amount seen (`firstDate`). */
  totalChangePct: number;
  firstDate: string;
}

/**
 * Only expenses whose latest change is at least `minChangePct` % (default 1)
 * in absolute value; zero or negative amounts are skipped. Largest increase
 * first, decreases last.
 */
export function priceChanges(
  items: { id: string; occurrences: PricedOccurrence[] }[],
  { minChangePct = 1 }: { minChangePct?: number } = {},
): PriceChange[] {
  const changes: PriceChange[] = [];
  for (const item of items) {
    const list = item.occurrences
      .filter((o) => o.amount > 0)
      .sort((a, b) => a.date.localeCompare(b.date));
    const last = list[list.length - 1];
    const first = list[0];
    if (!last || !first || list.length < 2) continue;
    const to = cents(last.amount);
    let since = last.date;
    let previous: PricedOccurrence | null = null;
    for (let i = list.length - 2; i >= 0; i--) {
      const o = list[i]!;
      if (cents(o.amount) !== to) {
        previous = o;
        break;
      }
      since = o.date;
    }
    if (!previous) continue;
    const from = cents(previous.amount);
    const changePct = ((to - from) / from) * 100;
    if (Math.abs(changePct) < minChangePct) continue;
    changes.push({
      id: item.id,
      from,
      to,
      difference: cents(to - from),
      changePct: round1(changePct),
      direction: to > from ? 'up' : 'down',
      since,
      lastAtOldPrice: previous.date,
      totalChangePct: round1(((to - first.amount) / first.amount) * 100),
      firstDate: first.date,
    });
  }
  return changes.sort(
    (a, b) => b.changePct - a.changePct || a.id.localeCompare(b.id),
  );
}
