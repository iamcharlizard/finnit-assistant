import { useTranslations } from 'use-intl';

import type { CapItem } from '@finnit/core/budgets/view';
import { TwView } from '@finnit/ui-native/lib/tw';
import { Text } from '@finnit/ui-native/components/ui/text';

import { CategoryTile } from './category-tile';
import { StatusText } from './status-text';
import { UsageBar } from './usage-bar';

/** One category cap: spent of the cap, a bar and what is left. */
export function CapListItem({ item }: { item: CapItem }) {
  const t = useTranslations('budgets.caps');
  return (
    <TwView className="flex-row items-start gap-3 rounded-card border border-outline bg-surface p-4">
      <CategoryTile iconKey={item.iconKey} color={item.color} />
      <TwView className="min-w-0 flex-1 gap-2">
        <TwView className="flex-row flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5">
          <TwView className="min-w-0 shrink">
            <Text weight="bold" numberOfLines={1} className="text-sm">
              {item.name}
            </Text>
            {item.parentName ? (
              <Text className="text-xs text-on-surface-variant">
                {item.parentName}
              </Text>
            ) : null}
          </TwView>
          <Text className="text-sm" style={{ fontVariant: ['tabular-nums'] }}>
            {t('spentOf', { spent: item.spent, cap: item.budgeted })}
          </Text>
        </TwView>
        <UsageBar
          percent={item.percent}
          status={item.status}
          label={t('barLabel', { category: item.name, percent: item.percent })}
        />
        <TwView className="flex-row justify-between gap-2">
          <StatusText status={item.status}>
            {item.over
              ? t('over', { amount: item.remaining })
              : item.status === 'over'
                ? t('reached')
                : t('left', { amount: item.remaining })}
          </StatusText>
          <Text className="text-xs text-on-surface-variant">
            {item.percent}%
          </Text>
        </TwView>
      </TwView>
    </TwView>
  );
}
