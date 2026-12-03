import type { MergeSide } from '@finnit/core/duplicates/view';
import { cn } from '@finnit/ui-native/lib/utils';
import { TwView } from '@finnit/ui-native/lib/tw';
import { Text } from '@finnit/ui-native/components/ui/text';

/** One of the two records being merged: the one that stays (green) or goes. */
export function SideCard({
  side,
  label,
  keep,
}: {
  side: MergeSide;
  label: string;
  keep: boolean;
}) {
  return (
    <TwView
      className={cn(
        'gap-1 rounded-xl border p-3',
        keep ? 'border-income-40 bg-income-5' : 'border-outline bg-track',
      )}
    >
      <Text
        weight="bold"
        className={cn(
          'text-[11px] tracking-widest uppercase',
          keep ? 'text-income' : 'text-on-surface-variant',
        )}
      >
        {label}
      </Text>
      <Text weight="medium" numberOfLines={1} className="text-sm">
        {side.title}
      </Text>
      <Text weight="bold" className="text-sm">
        {side.amount}
      </Text>
      <Text numberOfLines={1} className="text-xs text-on-surface-variant">
        {[side.date, side.origin, side.category].join(' · ')}
      </Text>
    </TwView>
  );
}
