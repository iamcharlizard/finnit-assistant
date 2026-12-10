import * as React from 'react';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useTranslations } from 'use-intl';
import { Landmark } from 'lucide-react-native';

import {
  ACCOUNTS_QUERY,
  OVERVIEW_HISTORY_QUERY,
  type AccountsResult,
} from '@finnit/core/accounts/request';
import {
  buildOverviewTimeline,
  maskOverviewTimeline,
  type ApiAllBalanceHistory,
} from '@finnit/core/accounts/all-balance';
import { historyWindow } from '@finnit/core/accounts/balance-history';
import {
  buildAccountBalanceList,
  maskAccountBalanceList,
} from '@finnit/core/accounts/balance-list';
import { buildAccounts, maskAccountSummary } from '@finnit/core/accounts/view';
import { startOfDayIso, todayKey } from '@finnit/core/finance/dates';
import { TwPressable, TwView } from '@finnit/ui-native/lib/tw';
import { EmptyState } from '@finnit/ui-native/components/ui/empty-state';
import { Switch } from '@finnit/ui-native/components/ui/switch';
import { Text } from '@finnit/ui-native/components/ui/text';

import { AccountCardStack } from '@/components/accounts/account-card-stack';
import { AddAccountSheet } from '@/components/accounts/add-account-sheet';
import { AccountBalanceList } from '@/components/accounts/account-balance-list';
import { AccountsOverview } from '@/components/accounts/accounts-overview';
import { HeaderAddButton } from '@/components/shell/header-add-button';
import { Screen } from '@/components/shell/screen';
import { useAuth } from '@/contexts/AuthContext';
import { useView } from '@/lib/graphql/use-view';
import { useLocalizer } from '@/lib/i18n/i18n-provider';
import { useAmountsVisibility } from '@/lib/privacy/amounts-visibility';
import { useOnTransactionsChanged } from '@/lib/transactions/events';

/**
 * Cuentas y tarjetas: every account as a card stack (each with what it has
 * or owes in its header) and the balance list; a tap opens the account.
 */
export function AccountsScreen() {
  const t = useTranslations();
  const router = useRouter();
  const { user } = useAuth();
  const l = useLocalizer();
  const [showArchived, setShowArchived] = React.useState(false);
  const [adding, setAdding] = React.useState(false);
  // `?add=1` (a guide's "Agregar una cuenta"): opens the sheet, then the param goes.
  const { add } = useLocalSearchParams<{ add?: string }>();
  const [lastAdd, setLastAdd] = React.useState<string | undefined>(undefined);
  if (add !== lastAdd) {
    setLastAdd(add);
    if (add === '1') setAdding(true);
  }
  React.useEffect(() => {
    if (add === '1') router.setParams({ add: undefined });
  }, [add, router]);
  // Where the content under the card deck starts (the screen's snap point).
  const [snapTo, setSnapTo] = React.useState<number | undefined>(undefined);
  const today = todayKey();
  const { hidden } = useAmountsVisibility();

  const { view, loading, error, refreshing, refresh } = useView({
    query: ACCOUNTS_QUERY,
    variables: {},
    build: (data: AccountsResult) => ({
      all: data.accounts.edges.map((e) => e.node),
      connections: data.bankConnections,
      archivedCount: data.accounts.edges.filter((e) => e.node.archived).length,
    }),
  });
  // "Todas las cuentas": today's totals (the API leaves out the accounts
  // that don't count in the total).
  const window = historyWindow(null, today);
  const overview = useView({
    query: OVERVIEW_HISTORY_QUERY,
    variables: {
      historyFrom: startOfDayIso(window.from),
      historyTo: startOfDayIso(window.to),
    },
    build: (data: { accountsBalanceHistory: ApiAllBalanceHistory }) =>
      data.accountsBalanceHistory,
  });
  const shown = React.useMemo(
    () =>
      view
        ? buildAccounts(view.all, view.connections, l, { showArchived })
        : [],
    [view, l, showArchived],
  );

  const balances = React.useMemo(() => {
    const list = buildAccountBalanceList(shown, today, l);
    return hidden ? maskAccountBalanceList(list) : list;
  }, [shown, today, l, hidden]);
  // "Ocultar montos": the deck shows the accounts masked.
  const deck = React.useMemo(
    () => (hidden ? shown.map(maskAccountSummary) : shown),
    [shown, hidden],
  );
  const timeline = React.useMemo(() => {
    const history = overview.view;
    if (!history) return null;
    const built = buildOverviewTimeline(
      history,
      {
        day: null,
        today,
        hasCards: shown.some(
          (a) =>
            a.type === 'credit' &&
            !a.archived &&
            a.currency === history.currency,
        ),
      },
      l,
    );
    return built && hidden ? maskOverviewTimeline(built) : built;
  }, [overview.view, shown, today, l, hidden]);
  const open = (accountId: string) =>
    router.push({ pathname: '/accounts/[accountId]', params: { accountId } });

  const reload = () => {
    void overview.refresh();
    return refresh();
  };
  useOnTransactionsChanged(reload);

  return (
    <Screen
      title={t('accounts.title')}
      snapTo={shown.length > 0 ? snapTo : undefined}
      headerTools={
        <HeaderAddButton
          label={t('accounts.add')}
          onPress={() => setAdding(true)}
        />
      }
      loading={loading}
      error={error}
      refreshing={refreshing}
      onRefresh={reload}
    >
      {adding ? (
        <AddAccountSheet
          existingNames={view?.all.map((a) => a.name) ?? []}
          onClose={() => setAdding(false)}
          onConnectBank={() => {
            setAdding(false);
            router.push('/connect-bank');
          }}
          onCreated={(accountId) => {
            setAdding(false);
            reload();
            router.push({
              pathname: '/accounts/[accountId]',
              params: { accountId },
            });
          }}
        />
      ) : null}
      {view ? (
        shown.length === 0 && view.archivedCount === 0 ? (
          <EmptyState
            icon={Landmark}
            title={t('accounts.emptyTitle')}
            description={t('accounts.emptyDescription')}
            action={{
              label: t('accounts.add'),
              onPress: () => setAdding(true),
            }}
          />
        ) : (
          <TwView className="gap-6">
            <AccountCardStack
              accounts={deck}
              holderName={user?.name ?? ''}
              onSelect={open}
            />
            {/* Everything under the deck: the screen settles with the deck
                whole or scrolled just out of sight (this block's top). */}
            <TwView
              className="gap-6"
              onLayout={(event) => setSnapTo(event.nativeEvent.layout.y)}
            >
              {view.archivedCount > 0 ? (
                <TwPressable
                  accessibilityRole="switch"
                  accessibilityState={{ checked: showArchived }}
                  onPress={() => setShowArchived((v) => !v)}
                  className="flex-row items-center justify-between gap-3 px-1"
                >
                  <Text className="text-sm text-on-surface-variant">
                    {t('accounts.showArchived', {
                      count: String(view.archivedCount),
                    })}
                  </Text>
                  <Switch
                    checked={showArchived}
                    onCheckedChange={setShowArchived}
                    accessibilityLabel={t('accounts.showArchived', {
                      count: String(view.archivedCount),
                    })}
                  />
                </TwPressable>
              ) : null}
              {timeline ? <AccountsOverview timeline={timeline} /> : null}
              <AccountBalanceList groups={balances} onSelect={open} />
            </TwView>
          </TwView>
        )
      ) : null}
    </Screen>
  );
}
