import { ArrowDown, ArrowRight, ArrowUp } from 'lucide-react-native';

import type { ComparisonView } from '@finnit/core/advisor/view';
import { TONE_TEXT } from '@finnit/ui-native/components/advisor/tone';
import { cn } from '@finnit/ui-native/lib/utils';
import { TwView } from '@finnit/ui-native/lib/tw';
import { Icon } from '@finnit/ui-native/components/ui/icon';
import { Text } from '@finnit/ui-native/components/ui/text';

const tabular = { fontVariant: ['tabular-nums' as const] };
const ARROW = { up: ArrowUp, down: ArrowDown, same: ArrowRight };
const TONE_TOKEN = {
  positive: '--income',
  negative: '--expense',
  warning: '--highlight',
  neutral: '--on-surface-variant',
} as const;

/** Before and after side by side ("¿Te alcanza?"), with the change and a verdict. */
export function ComparisonBlockView({ view }: { view: ComparisonView }) {
  return (
    <TwView className="gap-2">
      {view.verdict ? (
        <TwView className="self-start rounded-full bg-track px-3 py-1">
          <Text weight="bold" className={cn('text-xs', TONE_TEXT[view.verdict.tone])}>
            {view.verdict.label}
          </Text>
        </TwView>
      ) : null}
      <TwView className="flex-row gap-2" importantForAccessibility="no-hide-descendants">
        <TwView className="flex-1" />
        <Text className="w-24 text-right text-[11px] text-on-surface-variant">{view.beforeLabel}</Text>
        <Text className="w-24 text-right text-[11px] text-on-surface-variant">{view.afterLabel}</Text>
      </TwView>
      {view.rows.map((row) => (
        <TwView
          key={row.key}
          accessible
          accessibilityLabel={`${row.label}: ${view.beforeLabel} ${row.before}, ${view.afterLabel} ${row.after}${row.change ? `, ${row.change}` : ''}`}
          className="gap-0.5 border-t border-outline pt-2"
        >
          <TwView className="flex-row items-center gap-2">
            <Text weight="medium" className="flex-1 text-sm">
              {row.label}
            </Text>
            <Text className="w-24 text-right text-sm text-on-surface-variant" style={tabular}>
              {row.before}
            </Text>
            <Text weight="medium" className="w-24 text-right text-sm" style={tabular}>
              {row.after}
            </Text>
          </TwView>
          {row.change ? (
            <TwView className="flex-row items-center justify-end gap-1">
              <Icon icon={ARROW[row.direction]} size={12} color={TONE_TOKEN[row.tone]} />
              <Text className={cn('text-xs', TONE_TEXT[row.tone])} style={tabular}>
                {row.change}
              </Text>
            </TwView>
          ) : null}
        </TwView>
      ))}
    </TwView>
  );
}
