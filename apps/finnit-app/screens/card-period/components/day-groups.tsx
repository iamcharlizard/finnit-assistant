import type { TransactionGroup } from '@finnit/core/finance/transactions';
import type { HistoryRow as Row } from '@finnit/core/history/view';
import { TwView } from '@finnit/ui-native/lib/tw';
import { Text } from '@finnit/ui-native/components/ui/text';

import { HistoryRow } from '@/components/history/history-row';

/** A cycle's movements by day, or `empty` when there are none. */
export function DayGroups({ groups, empty }: { groups: TransactionGroup<Row>[]; empty: string }) {
  if (groups.length === 0) {
    return <Text className="px-1 text-sm text-on-surface-variant">{empty}</Text>;
  }
  return (
    <>
      {groups.map((group) => (
        <TwView key={group.day} className="gap-2">
          <Text weight="medium" className="px-1 text-xs text-on-surface-variant">
            {group.heading}
          </Text>
          {group.rows.map((row) => (
            <HistoryRow key={row.id} row={row} />
          ))}
        </TwView>
      ))}
    </>
  );
}
