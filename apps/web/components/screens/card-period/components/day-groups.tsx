'use client';

import { useRouter } from 'next/navigation';

import { HistoryRow } from '@/components/history/history-row';
import type { TransactionGroup } from '@finnit/core/finance/transactions';
import type { HistoryRow as Row } from '@finnit/core/history/view';

/**
 * A cycle's movements by day, or `empty` when there are none. Each opens
 * its detail and has the history's right-click actions.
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
    <>
      {groups.map((group) => (
        <section key={group.day} className="flex flex-col gap-2">
          <h3 className="px-1 text-xs font-medium text-on-surface-variant">
            {group.heading}
          </h3>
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
    </>
  );
}
