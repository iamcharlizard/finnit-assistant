import { useTranslations } from 'use-intl';

import type { LenderItemResult, LenderItemView } from '@finnit/core/debts/lender-payment';
import { cn } from '@finnit/ui-native/lib/utils';
import { TwView } from '@finnit/ui-native/lib/tw';
import { Badge } from '@finnit/ui-native/components/ui/badge';
import { Checkbox } from '@finnit/ui-native/components/ui/checkbox';
import { Progress } from '@finnit/ui-native/components/ui/progress';
import { Text } from '@finnit/ui-native/components/ui/text';

/**
 * One debt or installment owed to the lender: tick, date (or "Sin fecha
 * límite"), concept, what is left, "Vencido", and a bar when paid in part
 * (the one it would end with when this payment reaches it).
 */
export function LenderItemRow({
  item,
  checked,
  result,
  first,
  onToggle,
}: {
  item: LenderItemView;
  checked: boolean;
  /** What this payment does to it, when it reaches it. */
  result: LenderItemResult | undefined;
  first: boolean;
  onToggle: (on: boolean) => void;
}) {
  const t = useTranslations('debts.lenderPayment');
  const progress = result ? result.progressAfter : item.progress;
  const partial = progress > 0 && progress < 1;
  return (
    <TwView className={cn('flex-row items-start gap-3 px-3 py-2.5', !first && 'border-t border-glass-border')}>
      <Checkbox checked={checked} onCheckedChange={onToggle} label={`${item.concept} · ${item.dateLabel}`} hideLabel className="pt-0.5" />
      <TwView className="min-w-0 flex-1 gap-1">
        <TwView className="flex-row items-start justify-between gap-2">
          <Text weight="medium" numberOfLines={2} className="min-w-0 flex-1 text-sm">
            {item.concept}
          </Text>
          <Text className="text-sm" style={{ fontVariant: ['tabular-nums'] }}>
            {item.dueLabel}
          </Text>
        </TwView>
        <TwView className="flex-row flex-wrap items-center gap-2">
          <Text className={cn('text-xs', item.overdue ? 'text-expense' : 'text-on-surface-variant')}>{item.dateLabel}</Text>
          {item.overdue ? <Badge variant="expense" label={t('overdue')} /> : null}
        </TwView>
        {item.paidLabel ? <Text className="text-[11px] text-on-surface-variant">{item.paidLabel}</Text> : null}
        {partial ? (
          <Progress
            value={progress * 100}
            indicatorColor={result ? 'var(--highlight)' : undefined}
            accessibilityLabel={item.paidLabel ?? item.dueLabel}
          />
        ) : null}
      </TwView>
    </TwView>
  );
}
