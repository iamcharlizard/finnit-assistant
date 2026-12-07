'use client';

import { useRouter } from 'next/navigation';

import { HistoryRow } from '@/components/history/history-row';
import { StickyDayHeading } from '@/components/sticky/sticky-day-heading';
import type { TransactionGroup } from '@finnit/core/finance/transactions';
import type { HistoryRow as Row } from '@finnit/core/history/view';

/**
 * A cycle's movements by day, or `empty` when there are none. Like the
 * history, each day's title sticks under the screen's toolbar while its
 * movements are on screen. Each movement opens its detail and has the
 * history's right-click actions.
 */
export function DayGroups({
  groups,
  empty,
  creditCardIds,
}: {
  groups: TransactionGroup<Row>[];
  empty: string;
  creditCardIds: ReadonlyArray<string>;
}) {
  const router = useRouter();
  if (groups.length === 0) {
    return <p className="px-1 text-sm text-on-surface-variant">{empty}</p>;
  }
  return (
    <div className="flex flex-col gap-6">
      {groups.map((group) => (
        <section key={group.day}>
          <StickyDayHeading heading={group.heading} as="h3" />
          <ul className="flex flex-col gap-2">
            {group.rows.map((row) => (
              <li key={row.id}>
                <HistoryRow
                  row={row}
                  creditCardIds={creditCardIds}
                  onChanged={() => router.refresh()}
                />
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}
