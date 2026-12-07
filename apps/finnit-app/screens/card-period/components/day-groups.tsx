import type { TransactionGroup } from '@finnit/core/finance/transactions';
import type { HistoryRow as Row } from '@finnit/core/history/view';
import { TwView } from '@finnit/ui-native/lib/tw';
import { Text } from '@finnit/ui-native/components/ui/text';
import { LabelSm } from '@finnit/ui-native/components/ui/typography';

import { HistoryRow } from '@/components/history/history-row';
import { StickyGroup } from '@/components/shell/sticky';

/**
 * A cycle's movements by day, or `empty` when there are none. Like the
 * history, each day's title sticks under the screen's fixed part while its
 * movements are on screen, and the next day's pushes it away.
 */
export function DayGroups({ groups, empty }: { groups: TransactionGroup<Row>[]; empty: string }) {
  if (groups.length === 0) {
    return <Text className="px-1 text-sm text-on-surface-variant">{empty}</Text>;
  }
  return (
    <TwView className="gap-6">
      {groups.map((group) => (
        <StickyGroup
          key={group.day}
          heading={
            // An opaque pill (like the history's), so stuck it reads over the rows.
            <TwView className="mb-3 rounded-full border border-glass-border bg-popover px-4 py-2">
              <LabelSm accessibilityRole="header">{group.heading}</LabelSm>
            </TwView>
          }
        >
          <TwView className="gap-2">
            {group.rows.map((row) => (
              <HistoryRow key={row.id} row={row} />
            ))}
          </TwView>
        </StickyGroup>
      ))}
    </TwView>
  );
}
