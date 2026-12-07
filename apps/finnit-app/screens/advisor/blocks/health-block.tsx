import type { HealthView } from '@finnit/core/advisor/view';
import type { HealthFactorRow } from '@finnit/core/health/view';
import { TONE_TEXT } from '@finnit/ui-native/components/advisor/tone';
import { FinancialHealthChart } from '@finnit/ui-native/components/finance/financial-health-chart';
import { cn } from '@finnit/ui-native/lib/utils';
import { TwView } from '@finnit/ui-native/lib/tw';
import { Text } from '@finnit/ui-native/components/ui/text';

const tabular = { fontVariant: ['tabular-nums' as const] };

/** A factor of the health score: name, figure, status and the lever (if any). */
export function HealthFactorItem({ factor }: { factor: HealthFactorRow }) {
  return (
    <TwView
      accessible
      accessibilityLabel={[factor.name, factor.value, factor.statusLabel, factor.hint].filter(Boolean).join(', ')}
      className="gap-0.5 border-t border-outline py-2"
    >
      <TwView className="flex-row items-center gap-2">
        <Text weight="medium" className="flex-1 text-sm">
          {factor.name}
        </Text>
        <Text className="text-sm" style={tabular}>
          {factor.value}
        </Text>
        <Text weight="medium" className={cn('w-20 text-right text-xs', TONE_TEXT[factor.tone])}>
          {factor.statusLabel}
        </Text>
      </TwView>
      {factor.hint ? <Text className="text-xs text-on-surface-variant">{factor.hint}</Text> : null}
    </TwView>
  );
}

/** The health thermometer (same chart as Inicio) and its factors. */
export function HealthBlockView({ view }: { view: HealthView }) {
  const { card } = view;
  return (
    <TwView className="gap-2">
      <FinancialHealthChart percentage={card.percentage} label={card.label} rating={card.rating} caption={card.caption} />
      <TwView>
        {card.factors.map((factor) => (
          <HealthFactorItem key={factor.key} factor={factor} />
        ))}
      </TwView>
    </TwView>
  );
}
