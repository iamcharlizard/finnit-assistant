import { cn } from '../../lib/utils';
import { TwView } from '../../lib/tw';
import { Text } from '../ui/text';
import { TONE_TEXT, type Tone } from './tone';

interface KpiItem {
  label: string;
  value: string;
  tone?: Tone;
  hint?: string;
}

interface KpiRowProps {
  items: KpiItem[];
  className?: string;
}

const tabular = { fontVariant: ['tabular-nums' as const] };

/**
 * A few key figures side by side (@finnit/ui's KpiRow): two per line on a
 * phone, each with its label, value (colored by tone) and an optional hint.
 */
function KpiRow({ items, className }: KpiRowProps) {
  return (
    <TwView className={cn('flex-row flex-wrap gap-2', className)}>
      {items.map((item, index) => (
        <TwView
          key={`${item.label}-${index}`}
          accessible
          accessibilityLabel={[item.label, item.value, item.hint].filter(Boolean).join(', ')}
          className="min-w-[45%] flex-1 gap-0.5 rounded-input bg-track px-3 py-2.5"
        >
          <Text numberOfLines={2} className="text-xs text-on-surface-variant">
            {item.label}
          </Text>
          <Text weight="bold" numberOfLines={1} className={cn('text-base', TONE_TEXT[item.tone ?? 'neutral'])} style={tabular}>
            {item.value}
          </Text>
          {item.hint ? <Text className="text-[11px] text-on-surface-variant">{item.hint}</Text> : null}
        </TwView>
      ))}
    </TwView>
  );
}

export { KpiRow, type KpiItem, type KpiRowProps };
