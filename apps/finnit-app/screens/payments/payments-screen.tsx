import * as React from 'react';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useQuery } from 'urql';
import { useTranslations } from 'use-intl';

import { summaryVariables } from '@finnit/core/calendar/summary';
import { isDayKey, todayKey, type DayKey } from '@finnit/core/finance/dates';
import { DEFAULT_CURRENCY } from '@finnit/core/finance/money';
import { SUGGESTIONS_QUERY } from '@finnit/core/recurring/api';
import { parseExpenseFilters, type ExpenseFilters } from '@finnit/core/recurring/filters';
import { parsePaymentFilters, type PaymentFilters } from '@finnit/core/recurring/payment-filters';
import { RECURRING_QUERY, recurringData, recurringVariables, type RecurringResult } from '@finnit/core/recurring/request';
import { PAYMENTS_TABS, parseTab, type PaymentsTab as PaymentsTabKey } from '@finnit/core/recurring/tabs';
import type { ApiRecurringSuggestion } from '@finnit/core/recurring/types';
import { buildRecurringView, maskExpenseItem, maskRecurringView } from '@finnit/core/recurring/view';
import { TwView } from '@finnit/ui-native/lib/tw';
import { Segmented } from '@finnit/ui-native/components/ui/segmented';
import { toast } from '@finnit/ui-native/components/ui/toaster';

import { ExpenseFormSheet, type ExpenseFormSubject } from '@/components/recurring/expense-form-sheet';
import { usePaymentActions } from '@/components/recurring/use-payment-actions';
import { HeaderAddButton } from '@/components/shell/header-add-button';
import { Screen } from '@/components/shell/screen';
import { toastSaved } from '@/lib/feedback/toasts';
import { useView } from '@/lib/graphql/use-view';
import { useAmountsVisibility } from '@/lib/privacy/amounts-visibility';
import { emitTransactionsChanged, useOnTransactionsChanged } from '@/lib/transactions/events';
import { requestWidgetSync } from '@/lib/widget/sync';

import { PaymentsTab } from './tabs/payments-tab';
import { RecurringTab } from './tabs/recurring-tab';
import { SuggestionsTab } from './tabs/suggestions-tab';
import { ALL, SummaryTab } from './tabs/summary-tab';
import { useRecurringActions } from './use-recurring-actions';

/**
 * Pagos: what is left to pay (with its calendar, folded under a heading),
 * the recurring expenses (create, edit, pause, delete, detail), the ones
 * found in the movements, and a summary of the month with charts. Replaces
 * the old "Pagos recurrentes" and "Calendario" (the web's /payments).
 */
export function PaymentsScreen() {
  const t = useTranslations();
  const tp = useTranslations('payments');
  const router = useRouter();
  const params = useLocalSearchParams<Record<string, string>>();
  const today = todayKey();
  const date: DayKey = isDayKey(params.date) ? params.date : today;
  const tab = parseTab(PAYMENTS_TABS, params.tab);
  const [selectedDay, setSelectedDay] = React.useState<DayKey | null>(null);
  const [calendarOpen, setCalendarOpen] = React.useState(true);
  const [paymentFilters, setPaymentFilters] = React.useState<PaymentFilters>(() => parsePaymentFilters(params));
  const [expenseFilters, setExpenseFilters] = React.useState<ExpenseFilters>(() => parseExpenseFilters(params));
  const [summaryAccount, setSummaryAccount] = React.useState(ALL);
  const [summaryKind, setSummaryKind] = React.useState(ALL);
  const [form, setForm] = React.useState<ExpenseFormSubject | null>(null);
  const paymentActions = usePaymentActions({ today });
  // `?new=1` (a guide's "Agregar un pago recurrente"): opens the form, then the param goes.
  const [lastNew, setLastNew] = React.useState<string | undefined>(undefined);
  if (params.new !== lastNew) {
    setLastNew(params.new);
    if (params.new === '1') setForm({ mode: 'create' });
  }
  React.useEffect(() => {
    if (params.new === '1') router.setParams({ new: undefined });
  }, [params.new, router]);
  const { hidden } = useAmountsVisibility();

  const changed = () => {
    requestWidgetSync();
    // Upcoming payments change (Inicio shows them).
    emitTransactionsChanged();
  };
  const recurringActions = useRecurringActions(changed);

  // The calendar's month (card purchases in installments are payments too).
  const period = useView({
    query: RECURRING_QUERY,
    variables: recurringVariables('month', date),
    build: (data: RecurringResult, loc) => buildRecurringView(recurringData(data), { view: 'month', date, today }, loc),
  });
  // The recurring expenses (card purchases in installments live in the card).
  const list = useView({
    query: RECURRING_QUERY,
    variables: recurringVariables('month', today, { excludeCardInstallments: true }),
    build: (data: RecurringResult, loc) => ({ view: buildRecurringView(recurringData(data), { view: 'month', date: today, today }, loc), data }),
    pause: tab !== 'recurring',
  });
  const summary = useView({
    query: RECURRING_QUERY,
    variables: summaryVariables(today),
    build: (data: RecurringResult) => recurringData(data),
    pause: tab !== 'summary',
  });
  // The first detection may call AI: only when the tab is open.
  const [suggestions, reloadSuggestions] = useQuery<{ recurringSuggestions: ApiRecurringSuggestion[] }>({
    query: SUGGESTIONS_QUERY,
    pause: tab !== 'suggestions',
  });

  const refresh = () => {
    if (tab === 'suggestions') {
      recurringActions.resetGone();
      reloadSuggestions({ requestPolicy: 'network-only' });
    }
    return Promise.all([
      period.refresh(),
      tab === 'recurring' ? list.refresh() : true,
      tab === 'summary' ? summary.refresh() : true,
    ]).then((loaded) => loaded.every(Boolean));
  };
  useOnTransactionsChanged(() => void refresh());

  const pendingSuggestions = (suggestions.data?.recurringSuggestions ?? []).filter((x) => !recurringActions.gone.has(x.fingerprint));
  const active = tab === 'recurring' ? list : tab === 'summary' ? summary : period;

  return (
    <Screen
      title={t('pageTitles.payments')}
      help={tp('help')}
      headerTools={tab === 'recurring' ? <HeaderAddButton label={tp('actions.new')} onPress={() => setForm({ mode: 'create' })} /> : undefined}
      sticky={
        <Segmented
          accessibilityLabel={tp('tabs.label')}
          options={PAYMENTS_TABS.map((value) => ({ value, label: tp(`tabs.${value}`) }))}
          value={tab}
          onValueChange={(next: PaymentsTabKey) => router.setParams({ tab: next === 'payments' ? undefined : next })}
        />
      }
      loading={active.loading}
      error={active.error}
      refreshing={active.refreshing}
      onRefresh={refresh}
    >
      <TwView className="gap-5">
        {tab === 'payments' && period.view ? (
          <PaymentsTab
            view={hidden ? maskRecurringView(period.view) : period.view}
            date={date}
            today={today}
            selectedDay={selectedDay}
            onSelectDay={setSelectedDay}
            calendarOpen={calendarOpen}
            onToggleCalendar={() => setCalendarOpen((open) => !open)}
            filters={paymentFilters}
            onFiltersChange={setPaymentFilters}
            actions={paymentActions}
          />
        ) : null}
        {tab === 'recurring' && list.view ? (
          <RecurringTab
            expenses={hidden ? list.view.view.expenses.map(maskExpenseItem) : list.view.view.expenses}
            filters={expenseFilters}
            onFiltersChange={setExpenseFilters}
            actions={recurringActions}
            onForm={setForm}
          />
        ) : null}
        {tab === 'suggestions' ? (
          <SuggestionsTab
            suggestions={pendingSuggestions}
            loading={suggestions.fetching && !suggestions.data}
            failed={!!suggestions.error}
            onRetry={() => reloadSuggestions({ requestPolicy: 'network-only' })}
            today={today}
            actions={recurringActions}
          />
        ) : null}
        {tab === 'summary' && summary.view ? (
          <SummaryTab
            data={summary.view}
            today={today}
            account={summaryAccount}
            onAccountChange={setSummaryAccount}
            kind={summaryKind}
            onKindChange={setSummaryKind}
          />
        ) : null}
      </TwView>
      {paymentActions.sheets}
      {form && list.view ? (
        <ExpenseFormSheet
          subject={form}
          accounts={list.view.data.accounts.edges.map((e) => e.node)}
          categories={list.view.data.categories}
          defaultCurrency={list.view.view.currency ?? DEFAULT_CURRENCY}
          onClose={() => setForm(null)}
          onSaved={(saved, name) => {
            const created = form.mode === 'create';
            setForm(null);
            if (!saved) return toast.info(t('recurring.toasts.noChanges'));
            toastSaved(t(created ? 'recurring.toasts.created' : 'recurring.toasts.updated', { name }), t);
            changed();
          }}
        />
      ) : null}
    </Screen>
  );
}
