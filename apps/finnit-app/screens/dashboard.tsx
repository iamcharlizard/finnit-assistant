import * as React from 'react';
import { useRouter } from 'expo-router';
import { useQuery } from 'urql';
import { useTranslations } from 'use-intl';
import { Landmark } from 'lucide-react-native';

import {
  BUDGETS_PATH,
  buildBudgetCard,
  maskBudgetCard,
  budgetOf,
} from '@finnit/core/budgets/view';
import {
  DASHBOARD_BUDGET_QUERY,
  DASHBOARD_QUERY,
  dashboardData,
  dashboardVariables,
  type DashboardBudgetResult,
  type DashboardResult,
} from '@finnit/core/dashboard/request';
import {
  buildDashboardView,
  maskDashboardView,
} from '@finnit/core/dashboard/view';
import { monthOf, todayKey } from '@finnit/core/finance/dates';
import { TwView } from '@finnit/ui-native/lib/tw';
import { EmptyState } from '@finnit/ui-native/components/ui/empty-state';

import { BudgetDashboardCard } from '@/components/budgets/budget-dashboard-card';
import { HIDDEN_ON_MOBILE } from '@/lib/nav/hidden';
import { TourTarget } from '@finnit/ui-native/components/tour/tour-target';

import { BalanceSummary } from '@/components/dashboard/balance-summary';
import { DashboardAccounts } from '@/components/dashboard/dashboard-accounts';
import { DashboardDebts } from '@/components/dashboard/dashboard-debts';
import { DashboardHealth } from '@/components/dashboard/dashboard-health';
import { DashboardStats } from '@/components/dashboard/dashboard-stats';
import { DashboardUpcoming } from '@/components/dashboard/dashboard-upcoming';
import { DashboardWelcome } from '@/components/dashboard/dashboard-welcome';
import { ToastDemoCard } from '@/components/dashboard/toast-demo-card';
import { SetupChecklistCard } from '@/components/dashboard/setup-checklist-card';
import { Screen } from '@/components/shell/screen';
import { useCanConnectBank } from '@/lib/banks/bank-sync-available';
import { useView } from '@/lib/graphql/use-view';
import { useOnTransactionsChanged } from '@/lib/transactions/events';
import { useLocalizer } from '@/lib/i18n/i18n-provider';
import { useAmountsVisibility } from '@/lib/privacy/amounts-visibility';

/**
 * Home: "Configura tu cuenta" while the user sets up, the available
 * balance (tap: Cuentas; the eye hides every amount), the analytics in a sideways row, the accounts, budget, upcoming payments
 * and debts.
 */
/** The budget card leads to Presupuestos, hidden on mobile for now. */
const BUDGETS_HIDDEN = HIDDEN_ON_MOBILE.has(BUDGETS_PATH);

export function DashboardScreen() {
  const t = useTranslations('dashboard');
  const tc = useTranslations('common');
  const ta = useTranslations('accounts');
  const router = useRouter();
  // Bank sync off for the platform: an account is added by hand instead.
  const canConnectBank = useCanConnectBank();
  const l = useLocalizer();
  const today = todayKey();
  const month = monthOf(today);

  const { hidden } = useAmountsVisibility();
  const {
    view: fullView,
    loading,
    error,
    refreshing,
    refresh,
  } = useView({
    query: DASHBOARD_QUERY,
    variables: dashboardVariables(today),
    build: (data: DashboardResult, loc) =>
      buildDashboardView(dashboardData(data), { today, month }, loc),
  });
  const view = fullView && hidden ? maskDashboardView(fullView) : fullView;
  const [budgetResult, refetchBudget] = useQuery<DashboardBudgetResult>({
    query: DASHBOARD_BUDGET_QUERY,
    variables: { ...month },
    pause: BUDGETS_HIDDEN,
  });
  const budget = budgetResult.data
    ? budgetOf(budgetResult.data.budgets, month)
    : null;
  const budgetCard =
    budget && budgetResult.data
      ? buildBudgetCard(
          budget,
          budgetResult.data.monthlyReport.totalExpenses,
          l,
        )
      : null;

  // Pull to refresh reloads the health card too (its own request).
  const [healthKey, setHealthKey] = React.useState(0);
  const onRefresh = () => {
    setHealthKey((n) => n + 1);
    if (!BUDGETS_HIDDEN) refetchBudget({ requestPolicy: 'network-only' });
    return refresh();
  };
  // A movement made anywhere (new-entry, a payment, a sync) moves the
  // balance: Inicio stays mounted under the tabs, so it reloads quietly.
  useOnTransactionsChanged(() => void onRefresh());

  if (view?.isEmpty) {
    return (
      <Screen
        title=""
        notifications
        refreshing={refreshing}
        onRefresh={onRefresh}
      >
        <TwView className="gap-4">
          {/* TEMPORARY: try the new toasts. */}
          <ToastDemoCard />
          <TourTarget id="balance">
            {/* "Configura tu cuenta"; the welcome card once it's hidden. */}
            <SetupChecklistCard fallback={<DashboardWelcome />} />
          </TourTarget>
        </TwView>
      </Screen>
    );
  }

  return (
    <Screen
      title=""
      notifications
      subtitle={view?.todayLabel}
      loading={loading}
      error={error}
      refreshing={refreshing}
      onRefresh={onRefresh}
    >
      {view ? (
        <TwView className="gap-4">
          {/* TEMPORARY: try the new toasts. */}
          <ToastDemoCard />
          <SetupChecklistCard />
          {view.balance ? (
            <TourTarget id="balance">
              <BalanceSummary balance={view.balance} />
            </TourTarget>
          ) : (
            <EmptyState
              icon={Landmark}
              title={t('noAccountsTitle')}
              description={t(canConnectBank ? 'noAccountsDescription' : 'noAccountsDescriptionManual')}
              action={
                canConnectBank
                  ? { label: tc('connectBank'), onPress: () => router.push('/connect-bank') }
                  : { label: ta('add'), onPress: () => router.navigate('/accounts') }
              }
            />
          )}
          <DashboardStats stats={view.stats} />
          <DashboardHealth refreshKey={healthKey} />
          {view.accounts.length > 0 ? (
            <DashboardAccounts
              accounts={view.accounts}
              count={view.accountCount}
            />
          ) : null}
          {budgetCard && !BUDGETS_HIDDEN ? <BudgetDashboardCard card={hidden ? maskBudgetCard(budgetCard) : budgetCard} /> : null}
          <DashboardUpcoming rows={view.upcoming} />
          {view.debts ? (
            <DashboardDebts
              insights={view.debts.insights}
              today={view.debts.today}
              hidden={hidden}
            />
          ) : null}
        </TwView>
      ) : null}
    </Screen>
  );
}
