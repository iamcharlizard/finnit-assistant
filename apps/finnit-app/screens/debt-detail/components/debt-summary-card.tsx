import { useTranslations } from 'use-intl';

import { cn } from '@finnit/ui-native/lib/utils';
import { TwView } from '@finnit/ui-native/lib/tw';
import { Card } from '@finnit/ui-native/components/ui/card';
import { Progress } from '@finnit/ui-native/components/ui/progress';
import { Text } from '@finnit/ui-native/components/ui/text';

import { ActionsMenu, type MenuAction } from '@/components/shell/actions-menu';

import type { DebtDetailView } from '../use-debt-detail';

/** What's left of the debt, its progress, the next payment and the totals. */
export function DebtSummaryCard({ view, actions }: { view: DebtDetailView; actions: MenuAction[] }) {
  const t = useTranslations('debts.detail');
  return (
    <Card className="gap-3">
      <TwView className="flex-row items-start justify-between gap-2">
        <TwView className="min-w-0 flex-1 gap-3">
          <Text className="text-xs text-on-surface-variant">{t('remaining')}</Text>
          <Text weight="bold" className="text-3xl" style={{ fontVariant: ['tabular-nums'] }}>
            {view.remaining}
          </Text>
        </TwView>
        <TwView className="-mr-2 -mt-2">
          <ActionsMenu label={t('summaryActions')} actions={actions} />
        </TwView>
      </TwView>
      <Progress value={view.paidPercent} indicatorColor="var(--income)" accessibilityLabel={t('progress', { percent: view.paidPercent })} />
      <Text className="text-xs text-on-surface-variant">{t('progress', { percent: view.paidPercent })}</Text>
      <Text weight="medium" className={cn('text-sm', view.next?.overdue ? 'text-expense' : 'text-on-background')}>
        {view.next ? t(view.next.overdue ? 'nextOverdue' : 'next', { date: view.next.dateLabel, amount: view.next.amountLabel }) : t('noNext')}
      </Text>
      <TwView className="flex-row gap-3 border-t border-outline pt-3">
        <TwView className="flex-1">
          <Text className="text-xs text-on-surface-variant">{t('totalOwed')}</Text>
          <Text weight="bold" className="text-sm">
            {view.totalOwed}
          </Text>
          <Text className="text-xs text-on-surface-variant">{view.interest ? t('interest', { amount: view.interest }) : t('noInterest')}</Text>
        </TwView>
        <TwView className="flex-1">
          <Text className="text-xs text-on-surface-variant">{t('paid')}</Text>
          <Text weight="bold" className="text-sm">
            {view.paid}
          </Text>
          {view.historicalPaid ? <Text className="text-xs text-on-surface-variant">{t('historicalPaid', { amount: view.historicalPaid })}</Text> : null}
        </TwView>
      </TwView>
    </Card>
  );
}
