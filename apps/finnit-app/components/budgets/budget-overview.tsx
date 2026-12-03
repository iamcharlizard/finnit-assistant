import { useTranslations } from 'use-intl';

import type { BudgetTotals } from '@finnit/core/budgets/view';
import { TwView } from '@finnit/ui-native/lib/tw';
import { Text } from '@finnit/ui-native/components/ui/text';

import { StatusText } from './status-text';
import { UsageBar } from './usage-bar';

/** The month's whole budget against everything spent. */
export function BudgetOverview({ totals }: { totals: BudgetTotals }) {
  const t = useTranslations('budgets.overview');
  return (
    <TwView className="gap-3 rounded-card border border-outline bg-surface p-5">
      <Text
        weight="bold"
        className="text-xs uppercase tracking-[0.08em] text-on-surface-variant"
      >
        {t('title')}
      </Text>
      <TwView className="flex-row flex-wrap items-baseline gap-x-2">
        <Text
          weight="bold"
          className="text-3xl"
          style={{ fontVariant: ['tabular-nums'] }}
        >
          {totals.spent}
        </Text>
        <Text className="text-sm text-on-surface-variant">
          {t('of', { amount: totals.budgeted })}
        </Text>
      </TwView>
      <UsageBar
        percent={totals.percent}
        status={totals.status}
        label={t('barLabel', { percent: totals.percent })}
      />
      <TwView className="flex-row flex-wrap justify-between gap-2">
        <StatusText status={totals.status}>
          {totals.over
            ? t('over', { amount: totals.remaining })
            : t('left', { amount: totals.remaining })}
        </StatusText>
        <Text className="text-xs text-on-surface-variant">
          {t('used', { percent: totals.percent })}
        </Text>
      </TwView>
      <Text className="text-xs text-on-surface-variant">
        {totals.explicitTotal
          ? t('explicitTotal', { amount: totals.capsSum })
          : t('capsTotal')}
      </Text>
    </TwView>
  );
}
