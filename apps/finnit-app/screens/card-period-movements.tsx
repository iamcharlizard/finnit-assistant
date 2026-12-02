import * as React from 'react';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useQuery } from 'urql';
import { useTranslations } from 'use-intl';

import {
  CARD_PERIOD_MOVEMENTS_QUERY,
  buildCardPeriodMovements,
  periodMovementsVariables,
  periodWindow,
  type CardPeriodMovementsResult,
  type CardPeriodMovementsView,
} from '@finnit/core/accounts/card-movements';
import {
  CARD_PERIOD_QUERY,
  toCardPeriodView,
  type ApiCardPeriod,
  type CardPeriodResult,
} from '@finnit/core/accounts/card-period';
import { ACCOUNTS_QUERY, type AccountsResult } from '@finnit/core/accounts/request';
import { fullDate, todayKey } from '@finnit/core/finance/dates';
import { requestErrorMessage } from '@finnit/core/graphql/request';
import { TwView } from '@finnit/ui-native/lib/tw';
import { Button } from '@finnit/ui-native/components/ui/button';
import { Text } from '@finnit/ui-native/components/ui/text';

import { CardPeriodSummary } from '@/components/accounts/card-period-summary';
import { HistoryRow } from '@/components/history/history-row';
import { Screen } from '@/components/shell/screen';
import { useGql } from '@/lib/graphql/runner';
import { useLocalizer } from '@/lib/i18n/i18n-provider';
import { appHref } from '@/lib/nav/app-href';
import { useOnTransactionsChanged } from '@/lib/transactions/events';

const tabular = { fontVariant: ['tabular-nums' as const] };

type Loaded = { period: ApiCardPeriod; view: CardPeriodMovementsView; previousDue: string | null };

/**
 * One billing cycle of a credit card, opened from its "Movimientos del
 * periodo": its summary and its movements as its numbers count them. Its
 * charges by date; payments after the cut-off and up to the due date under
 * "Pagos a este periodo" (what "Pagado" adds up), not in the next cycle.
 */
export function CardPeriodMovementsScreen() {
  const { accountId, statementDate } = useLocalSearchParams<{ accountId: string; statementDate: string }>();
  const t = useTranslations('accounts.cardPeriodMovements');
  const tm = useTranslations('accounts.cardMovements');
  const l = useLocalizer();
  const gql = useGql();
  const router = useRouter();
  const [accounts] = useQuery<AccountsResult>({ query: ACCOUNTS_QUERY });
  const account = accounts.data?.accounts.edges.find((e) => e.node.id === accountId)?.node;
  const terms = account?.creditCardTerms ?? null;
  const [loaded, setLoaded] = React.useState<Loaded | null>(null);
  const [error, setError] = React.useState<unknown>(null);
  const [version, setVersion] = React.useState(0);
  useOnTransactionsChanged(() => setVersion((n) => n + 1));

  const load = React.useCallback(async (): Promise<Loaded> => {
    const { creditCardPeriod: period } = await gql<CardPeriodResult>(CARD_PERIOD_QUERY, { accountId, statementDate });
    if (!period) throw new Error(t('notFound'));
    const window = periodWindow(period, terms);
    const data = await gql<CardPeriodMovementsResult>(CARD_PERIOD_MOVEMENTS_QUERY, periodMovementsVariables(accountId, window));
    return {
      period,
      view: buildCardPeriodMovements(data, { accountId, window, today: todayKey() }, l),
      // Only when the cycle before's payments fall inside this one.
      previousDue: window.previousDue && window.previousDue >= window.periodStart ? window.previousDue : null,
    };
  }, [accountId, statementDate, terms, gql, l, t]);
  const show = React.useCallback((next: Loaded) => {
    setLoaded(next);
    setError(null);
  }, []);

  React.useEffect(() => {
    let live = true;
    load()
      .then((next) => live && show(next))
      .catch((e: unknown) => live && setError(e));
    return () => {
      live = false;
    };
  }, [load, show, version]);

  const today = todayKey();
  const period = loaded ? toCardPeriodView(loaded.period, today, l) : null;
  const view = loaded?.view ?? null;

  return (
    <Screen
      title={period ? t('title', { range: period.range }) : tm('title')}
      back
      withBottomNav={false}
      loading={!loaded && !error}
      error={!loaded && error ? requestErrorMessage(error, l.t) : undefined}
      onRefresh={() => load().then(show, setError)}
    >
      {period && view && loaded ? (
        <TwView className="gap-5">
          <CardPeriodSummary period={period} compact />

          <TwView className="flex-row gap-3 rounded-[20px] bg-surface p-4">
            <TwView className="flex-1">
              <Text className="text-xs text-on-surface-variant">{tm('count')}</Text>
              <Text weight="bold" className="text-sm" style={tabular}>
                {String(view.count)}
              </Text>
            </TwView>
            <TwView className="flex-1">
              <Text className="text-xs text-on-surface-variant">{tm('spent')}</Text>
              <Text weight="bold" className="text-sm text-expense" style={tabular}>
                {view.spent}
              </Text>
            </TwView>
            <TwView className="flex-1">
              <Text className="text-xs text-on-surface-variant">{tm('paidIn')}</Text>
              <Text weight="bold" className="text-sm text-income" style={tabular}>
                {view.paidIn}
              </Text>
            </TwView>
          </TwView>

          {period.status !== 'open' ? (
            <TwView className="gap-2">
              <TwView className="flex-row items-baseline justify-between gap-3 px-1">
                <Text accessibilityRole="header" weight="bold" className="text-base">
                  {t('payments')}
                </Text>
                <Text weight="bold" className="text-sm text-income" style={tabular}>
                  {view.paymentsTotal}
                </Text>
              </TwView>
              <Text className="px-1 text-xs text-on-surface-variant">
                {t('paymentsHint', { date: fullDate(loaded.period.paymentDueDate.slice(0, 10), l.locale) })}
              </Text>
              {view.payments.length === 0 ? (
                <Text className="px-1 text-sm text-on-surface-variant">{t('paymentsEmpty')}</Text>
              ) : (
                view.payments.map((group) => (
                  <TwView key={group.day} className="gap-2">
                    <Text weight="medium" className="px-1 text-xs text-on-surface-variant">
                      {group.heading}
                    </Text>
                    {group.rows.map((row) => (
                      <HistoryRow key={row.id} row={row} />
                    ))}
                  </TwView>
                ))
              )}
            </TwView>
          ) : null}

          <TwView className="gap-2">
            <Text accessibilityRole="header" weight="bold" className="px-1 text-base">
              {t('movements')}
            </Text>
            {loaded.previousDue ? (
              <Text className="px-1 text-xs text-on-surface-variant">
                {t('previousNote', { date: fullDate(loaded.previousDue, l.locale) })}
              </Text>
            ) : null}
            {view.groups.length === 0 ? (
              <Text className="px-1 text-sm text-on-surface-variant">{tm('empty')}</Text>
            ) : (
              view.groups.map((group) => (
                <TwView key={group.day} className="gap-2">
                  <Text weight="medium" className="px-1 text-xs text-on-surface-variant">
                    {group.heading}
                  </Text>
                  {group.rows.map((row) => (
                    <HistoryRow key={row.id} row={row} />
                  ))}
                </TwView>
              ))
            )}
          </TwView>

          {view.truncated ? (
            <Button variant="ghost" size="sm" className="self-start" label={tm('seeAll')} onPress={() => router.navigate(appHref(view.historyHref))} />
          ) : null}
        </TwView>
      ) : null}
    </Screen>
  );
}
