import * as React from 'react';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useQuery } from 'urql';
import { useTranslations } from 'use-intl';

import {
  CARD_PERIOD_MOVEMENTS_QUERY,
  buildCardPeriodMovements,
  maskCardPeriodMovements,
  periodMovementsVariables,
  periodWindow,
  type CardPeriodMovementsResult,
  type CardPeriodMovementsView,
} from '@finnit/core/accounts/card-movements';
import {
  CARD_PERIOD_QUERY,
  maskCardPeriodView,
  toCardPeriodView,
  type ApiCardPeriod,
  type CardPeriodResult,
} from '@finnit/core/accounts/card-period';
import { CARD_PERIOD_TABS, type CardPeriodTab } from '@finnit/core/accounts/card-period-tabs';
import { ACCOUNTS_QUERY, type AccountsResult } from '@finnit/core/accounts/request';
import { todayKey } from '@finnit/core/finance/dates';
import { requestErrorMessage } from '@finnit/core/graphql/request';
import { parseTab } from '@finnit/core/recurring/tabs';
import { TwView } from '@finnit/ui-native/lib/tw';
import { Segmented } from '@finnit/ui-native/components/ui/segmented';

import { CardPeriodSummary } from '@/components/accounts/card-period-summary';
import { Screen } from '@/components/shell/screen';
import { useGql } from '@/lib/graphql/runner';
import { useLocalizer } from '@/lib/i18n/i18n-provider';
import { useMaskedView } from '@/lib/privacy/use-masked';
import { useOnTransactionsChanged } from '@/lib/transactions/events';

import { InstallmentsTab } from './tabs/installments-tab';
import { MovementsTab } from './tabs/movements-tab';
import { PaymentsTab } from './tabs/payments-tab';

type Loaded = { period: ApiCardPeriod; view: CardPeriodMovementsView; previousDue: string | null };

/**
 * One billing cycle of a credit card, opened from "Ir a detalles del
 * periodo": its summary with "Pagar este periodo", and in tabs (`?tab=`)
 * its charges ("Gastos"; the tab keeps the value `movements`), the
 * payments made to it after the cut-off (what "Pagado" adds up) with its
 * other credits, and the installments it bills.
 *
 * The summary and the tabs stay fixed under the header (Screen's
 * `sticky`); only the open tab scrolls, its day titles sticking under them
 * (StickyGroup), like the history.
 */
export function CardPeriodScreen() {
  const params = useLocalSearchParams<{ accountId: string; statementDate: string; tab?: string }>();
  const { accountId, statementDate } = params;
  const tab = parseTab(CARD_PERIOD_TABS, params.tab);
  const t = useTranslations('accounts.cardPeriodMovements');
  const tm = useTranslations('accounts.cardMovements');
  const tp = useTranslations('cards.period');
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

  const built = React.useMemo(
    () => (loaded ? toCardPeriodView(loaded.period, todayKey(), l) : null),
    [loaded, l],
  );
  // "Ocultar montos": the summary, the tabs' totals and rows masked.
  const period = useMaskedView(built, maskCardPeriodView);
  const view = useMaskedView(loaded?.view, maskCardPeriodMovements);

  return (
    <Screen
      title={period ? t('title', { range: period.range }) : tm('title')}
      back
      withBottomNav={false}
      loading={!loaded && !error}
      error={!loaded && error ? requestErrorMessage(error, l.t) : undefined}
      onRefresh={() => load().then(show, setError)}
      sticky={
        <TwView className="gap-3">
          {period ? <CardPeriodSummary period={period} compact payLabel={tp('payThis')} /> : null}
          <Segmented
            accessibilityLabel={t('tabs.movements')}
            options={CARD_PERIOD_TABS.map((value) => ({ value, label: t(`tabs.${value}`) }))}
            value={tab}
            onValueChange={(next: CardPeriodTab) => router.setParams({ tab: next === 'movements' ? undefined : next })}
          />
        </TwView>
      }
    >
      {period && view && loaded ? (
        tab === 'movements' ? (
          <MovementsTab view={view} />
        ) : tab === 'payments' ? (
          <PaymentsTab
            view={view}
            open={period.status === 'open'}
            statementDate={loaded.period.statementDate.slice(0, 10)}
            paymentDueDate={loaded.period.paymentDueDate.slice(0, 10)}
            previousDue={loaded.previousDue}
          />
        ) : (
          <InstallmentsTab period={period} />
        )
      ) : null}
    </Screen>
  );
}
