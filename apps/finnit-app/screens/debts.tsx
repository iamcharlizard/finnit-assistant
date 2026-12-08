import * as React from 'react';
import { ScrollView, useWindowDimensions } from 'react-native';
import { useRouter } from 'expo-router';
import { useTranslations } from 'use-intl';
import { Gauge, Landmark, Percent, Wallet } from 'lucide-react-native';

import { buildDebtInsightsView } from '@finnit/core/debts/insights-view';
import { DEBTS_PAGE, DEBTS_QUERY, type DebtsResult } from '@finnit/core/debts/request';
import { buildDebtsView, maskDebtsView, type DebtItem } from '@finnit/core/debts/view';
import { isLoanTabDebt, type NewDebtKind } from '@finnit/core/debts/types';
import { todayKey } from '@finnit/core/finance/dates';
import { TwView } from '@finnit/ui-native/lib/tw';
import { EmptyState } from '@finnit/ui-native/components/ui/empty-state';
import { Segmented } from '@finnit/ui-native/components/ui/segmented';
import { Switch } from '@finnit/ui-native/components/ui/switch';
import { Text } from '@finnit/ui-native/components/ui/text';

import { BalanceProjectionChart } from '@/components/debts/insights/balance-projection-chart';
import { DebtTypeBars } from '@/components/debts/insights/debt-type-bars';
import { DebtCard } from '@/components/debts/debt-card';
import { SummaryCard } from '@/components/recurring/summary-card';
import { HeaderAddButton } from '@/components/shell/header-add-button';
import { Screen } from '@/components/shell/screen';
import { useView } from '@/lib/graphql/use-view';
import { useAmountsVisibility } from '@/lib/privacy/amounts-visibility';
import { useOnTransactionsChanged } from '@/lib/transactions/events';

type Tab = 'summary' | 'loans' | 'other';

/** Deudas: totals and charts, loans, and cards / other debts (the web's three tabs). */
export function DebtsScreen() {
  const t = useTranslations('debts');
  const router = useRouter();
  const { width } = useWindowDimensions();
  const today = todayKey();
  const [tab, setTab] = React.useState<Tab>('summary');
  // "Mostrar liquidadas" per list tab (off by default, like the web).
  const [showPaidOff, setShowPaidOff] = React.useState({ loans: false, other: false });
  const { hidden } = useAmountsVisibility();
  const { view: built, loading, error, refreshing, refresh } = useView({
    query: DEBTS_QUERY,
    variables: { first: DEBTS_PAGE },
    build: (data: DebtsResult, l) => {
      const debts = data.debts.edges.map((e) => e.node);
      const accounts = data.accounts.edges.map((e) => e.node);
      return {
        all: buildDebtsView({ debts, accounts }, { today }, l),
        insights: buildDebtInsightsView(data.debtInsights, { today, includeMsi: false }, l),
      };
    },
  });
  useOnTransactionsChanged(refresh);
  const view = built && hidden ? { ...built, all: maskDebtsView(built.all) } : built;
  const cardWidth = Math.round(width * 0.72);
  const open = (item: DebtItem) => router.push({ pathname: '/planning/debts/[id]', params: { id: item.id } });
  const loans = view?.all.debts.filter((d) => isLoanTabDebt(d.debt)) ?? [];
  // Cards, card purchases in installments and other debts.
  const others = view?.all.debts.filter((d) => !isLoanTabDebt(d.debt)) ?? [];
  const tabItems = tab === 'loans' ? loans : tab === 'other' ? others : [];
  const create = (kind: NewDebtKind) => router.push({ pathname: '/new-debt', params: { kind } });

  return (
    <Screen
      title={t('title')}
      help={t('subtitle')}
      sticky={
        view && view.all.debts.length > 0 ? (
          <TwView className="gap-3">
            <Segmented
              accessibilityLabel={t('title')}
              options={[
                { value: 'summary', label: t('tabs.summary') },
                { value: 'loans', label: t('tabs.loans', { count: loans.length }) },
                // Short on a phone: cards, their purchases in installments and other debts.
                { value: 'other', label: t('tabs.otherShort', { count: others.length }) },
              ]}
              value={tab}
              onValueChange={(next) => setTab(next as Tab)}
            />
            {/* Fixed with the tabs, so it stays at hand while the list scrolls. */}
            {tab !== 'summary' && tabItems.some((item) => item.paidOff) ? (
              <TwView className="flex-row items-center justify-end gap-3">
                <Text className="text-sm text-on-surface-variant">{t('list.showPaidOff')}</Text>
                <Switch
                  checked={showPaidOff[tab]}
                  onCheckedChange={(on) => setShowPaidOff((current) => ({ ...current, [tab]: on }))}
                  accessibilityLabel={t('list.showPaidOff')}
                />
              </TwView>
            ) : null}
          </TwView>
        ) : undefined
      }
      headerTools={<HeaderAddButton label={t('new')} onPress={() => create(tab === 'other' ? 'card_installments' : 'institutional')} />}
      loading={loading}
      error={error}
      refreshing={refreshing}
      onRefresh={refresh}
    >
      {view ? (
        view.all.debts.length === 0 ? (
          <EmptyState icon={Landmark} title={t('empty.title')} description={t('empty.description')} />
        ) : (
          <TwView className="gap-5">
            {tab === 'summary' ? (
              <>
                <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 12 }} snapToInterval={cardWidth + 12} decelerationRate="fast">
                  <SummaryCard
                    width={cardWidth}
                    icon={Wallet}
                    accent="#ba1a1a"
                    label={t('summary.owed')}
                    amount={view.all.totals.owed}
                    detail={t('summary.owedDetail', { count: view.all.totals.active, paidOff: view.all.totals.paidOff })}
                  />
                  <SummaryCard width={cardWidth} icon={Gauge} accent="#00696e" label={t('summary.minimums')} amount={view.all.totals.minimums} detail={t('summary.minimumsDetail')} />
                  <SummaryCard
                    width={cardWidth}
                    icon={Percent}
                    accent="#6c72cb"
                    label={t('summary.rate')}
                    amount={view.all.totals.weightedRate ?? '—'}
                    detail={view.all.totals.weightedRate ? t('summary.rateMissing', { count: view.all.totals.withoutRate }) : t('summary.rateUnknown')}
                  />
                </ScrollView>
                {/* "Ocultar montos": the charts would draw the amounts. */}
                {hidden ? null : (
                  <>
                    <DebtTypeBars bars={view.insights.types} />
                    <BalanceProjectionChart points={view.insights.projection} paidOffLabel={view.insights.paidOffLabel} />
                  </>
                )}
              </>
            ) : (
              <DebtCards items={tabItems} showPaidOff={showPaidOff[tab]} empty={tab === 'loans' ? t('empty.title') : t('otherEmpty.title')} onOpen={open} />
            )}
          </TwView>
        )
      ) : null}
    </Screen>
  );
}

/**
 * A tab's debt cards. Paid-off ones stay hidden unless "Mostrar liquidadas"
 * (fixed with the tabs) is on.
 */
function DebtCards({ items, showPaidOff, empty, onOpen }: { items: DebtItem[]; showPaidOff: boolean; empty: string; onOpen: (item: DebtItem) => void }) {
  const shown = showPaidOff ? items : items.filter((item) => !item.paidOff);
  return (
    <TwView className="gap-3">
      {shown.length === 0 ? <EmptyState icon={Landmark} title={empty} /> : shown.map((item) => <DebtCard key={item.id} item={item} onOpen={() => onOpen(item)} />)}
    </TwView>
  );
}
