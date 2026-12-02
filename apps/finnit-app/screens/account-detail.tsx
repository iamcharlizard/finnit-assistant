import * as React from 'react';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useQuery } from 'urql';
import { useTranslations } from 'use-intl';

import {
  ACCOUNTS_QUERY,
  ACCOUNT_DETAIL_QUERY,
  CARD_SUMMARY_QUERY,
  RECENT_COUNT,
  type AccountDetailResult,
  type AccountsResult,
  type CardMonthResult,
} from '@finnit/core/accounts/request';
import { historyWindow } from '@finnit/core/accounts/balance-history';
import { buildAccountDetail, buildAccounts } from '@finnit/core/accounts/view';
import { buildCreditUsageView } from '@finnit/core/accounts/credit-usage';
import { CARD_TABS, parseTab, type CardTab } from '@finnit/core/recurring/tabs';
import { indexCategories } from '@finnit/core/finance/categories';
import {
  endOfDayIso,
  lastDayOf,
  monthOf,
  startOfDayIso,
  todayKey,
} from '@finnit/core/finance/dates';
import { toTransactionRow } from '@finnit/core/finance/transactions';
import { ArrowRight } from 'lucide-react-native';

import { TwView } from '@finnit/ui-native/lib/tw';
import { Button } from '@finnit/ui-native/components/ui/button';
import { Icon } from '@finnit/ui-native/components/ui/icon';
import { Segmented } from '@finnit/ui-native/components/ui/segmented';
import { Text } from '@finnit/ui-native/components/ui/text';

import { AccountCardVisual } from '@/components/accounts/account-card-visual';
import { CardPeriods } from '@/components/accounts/card-periods';
import { CardPeriodSpending } from '@/components/accounts/card-period-spending';
import { CardPlansTab } from '@/components/accounts/card-plans-tab';
import { CreditUsageCard } from '@/components/accounts/credit-usage-card';
import { AccountStats } from '@/components/accounts/account-stats';
import {
  AccountStatusBadge,
  ExcludedFromTotalBadge,
} from '@/components/accounts/account-status-badge';
import { InTotalSwitch } from '@/components/accounts/in-total-switch';
import { Screen } from '@/components/shell/screen';
import { StickyGroup } from '@/components/shell/sticky';
import { useAuth } from '@/contexts/AuthContext';
import { useLocalizer } from '@/lib/i18n/i18n-provider';
import { appHref } from '@/lib/nav/app-href';
import { useOnTransactionsChanged } from '@/lib/transactions/events';

/**
 * One account (the web's /accounts/<id>): its card and badges; a credit
 * card in tabs (Resumen, Periodos, Pagos a meses, `?tab=`) that stick under
 * the header while the card scrolls away; any other account with its
 * figures and a link to its movements.
 */
export function AccountDetailScreen() {
  const { accountId, tab: tabParam } = useLocalSearchParams<{ accountId: string; tab?: string }>();
  const router = useRouter();
  const tab = parseTab(CARD_TABS, tabParam);
  // Where the tabs start: the screen settles there (card whole or gone).
  const [snapTo, setSnapTo] = React.useState<number | undefined>(undefined);
  const t = useTranslations('accounts');
  const l = useLocalizer();
  const { user } = useAuth();
  const today = todayKey();
  const month = monthOf(today);
  const window = historyWindow(null, today);

  const [accountsResult, refetchAccounts] = useQuery<AccountsResult>({
    query: ACCOUNTS_QUERY,
  });
  const card = React.useMemo(() => {
    if (!accountsResult.data) return null;
    const all = buildAccounts(
      accountsResult.data.accounts.edges.map((e) => e.node),
      accountsResult.data.bankConnections,
      l,
      { showArchived: true },
    );
    return all.find((a) => a.id === accountId) ?? null;
  }, [accountsResult.data, l, accountId]);

  const [detailResult, refetchDetail] = useQuery<AccountDetailResult>({
    query: ACCOUNT_DETAIL_QUERY,
    variables: {
      accountId,
      recent: RECENT_COUNT,
      from: startOfDayIso(today),
      to: endOfDayIso(lastDayOf(month)),
      dayStart: null,
      dayEnd: null,
      historyFrom: startOfDayIso(window.from),
      historyTo: startOfDayIso(window.to),
    },
  });
  const [summaryResult, refetchSummary] = useQuery<CardMonthResult>({
    query: CARD_SUMMARY_QUERY,
    variables: { accountId, ...month },
    pause: card?.type !== 'credit',
  });

  const detail = React.useMemo(() => {
    if (!card || !detailResult.data) return null;
    const categories = indexCategories(detailResult.data.categories);
    return buildAccountDetail(
      card,
      {
        today,
        recent: detailResult.data.recent.edges.map((e) =>
          toTransactionRow(e.node, categories, l, { withDate: true }),
        ),
        summary: summaryResult.data?.cardMonthSummary ?? null,
        pending: detailResult.data.upcomingPayments,
      },
      l,
    );
  }, [card, detailResult.data, summaryResult.data, today, l]);

  const usage = React.useMemo(
    () => (card ? buildCreditUsageView(summaryResult.data?.creditUsage ?? null, card.currency, card.credit?.limit ?? null, l) : null),
    [card, summaryResult.data, l],
  );

  const refreshing =
    (accountsResult.fetching || detailResult.fetching) && Boolean(detail);
  const reload = () => {
    refetchAccounts({ requestPolicy: 'network-only' });
    refetchDetail({ requestPolicy: 'network-only' });
    if (card?.type === 'credit')
      refetchSummary({ requestPolicy: 'network-only' });
  };
  useOnTransactionsChanged(reload);

  const subtitle = card
    ? [
        card.label !== card.name ? card.name : null,
        card.bankName,
        card.last4 ? `•${card.last4}` : null,
      ]
        .filter(Boolean)
        .join(' · ')
    : undefined;

  return (
    <Screen
      title={card?.label ?? t('title')}
      back
      withBottomNav={false}
      loading={!detail && (accountsResult.fetching || detailResult.fetching)}
      error={!detail ? (accountsResult.error ?? detailResult.error) : undefined}
      refreshing={refreshing}
      onRefresh={reload}
      snapTo={card?.type === 'credit' ? snapTo : undefined}
    >
      {card && detail ? (
        <TwView className="gap-4">
          {/* In the content (not Screen's subtitle) so the tabs' offset counts it. */}
          {subtitle ? <Text className="px-1 text-sm text-on-surface-variant">{subtitle}</Text> : null}
          <TwView
            className="self-center"
            style={{ width: '100%', maxWidth: 360 }}
          >
            <AccountCardVisual account={card} holderName={user?.name ?? ''} />
          </TwView>
          <TwView className="flex-row items-center gap-2 px-1">
            <AccountStatusBadge
              linked={card.linked}
              archived={card.archived}
              defaultCash={card.defaultCash}
            />
            {card.includedInTotal ? null : <ExcludedFromTotalBadge />}
          </TwView>
          {card.archived ? (
            <Text className="px-1 text-xs text-on-surface-variant">
              {t('archive.archivedNote')}
            </Text>
          ) : null}
          {card.type === 'credit' ? (
            <TwView onLayout={(event) => setSnapTo(event.nativeEvent.layout.y)}>
              <StickyGroup
                className="gap-4"
                heading={
                  <TwView className="rounded-full bg-popover">
                    <Segmented
                      accessibilityLabel={t('cardTabs.summary')}
                      // Movimientos is now the cycles ("Periodos"); each opens its movements.
                      options={CARD_TABS.map((value) => ({ value, label: t(value === 'movements' ? 'cardTabs.periods' : `cardTabs.${value}`) }))}
                      value={tab}
                      onValueChange={(next: CardTab) => router.setParams({ tab: next === 'summary' ? undefined : next })}
                    />
                  </TwView>
                }
              >
                {tab === 'summary' ? (
                  <>
                    <AccountStats detail={detail} usage={usage} />
                    {usage ? <CreditUsageCard usage={usage} /> : null}
                    <CardPeriodSpending key={`${card.id}:${card.amount}`} accountId={card.id} />
                    {card.archived ? null : <InTotalSwitch key={String(card.includedInTotal)} accountId={card.id} included={card.includedInTotal} />}
                  </>
                ) : tab === 'movements' ? (
                  <CardPeriods
                    key={`${card.id}:${card.amount}:${card.statementDay}:${card.paymentDueDay}`}
                    accountId={card.id}
                    terms={{
                      statementDay: card.statementDay,
                      paymentDueDay: card.paymentDueDay,
                      interestRateAnnual: card.interestRateAnnual,
                    }}
                  />
                ) : (
                  <CardPlansTab accountId={card.id} />
                )}
              </StickyGroup>
            </TwView>
          ) : (
            <>
              <AccountStats detail={detail} />
              {/* The movements live in the history, filtered by this account. */}
              <Button
                variant="outline"
                label={t('detail.viewMovements')}
                trailing={<Icon icon={ArrowRight} size={16} color="--brand-ink" />}
                onPress={() => router.navigate(appHref(detail.historyHref))}
                className="w-full"
              />
              {card.archived ? null : <InTotalSwitch key={String(card.includedInTotal)} accountId={card.id} included={card.includedInTotal} />}
            </>
          )}
        </TwView>
      ) : null}
    </Screen>
  );
}
