import * as React from 'react';
import { Alert, ScrollView, useWindowDimensions } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useQuery } from 'urql';
import { useTranslations } from 'use-intl';
import { CalendarCheck, CalendarClock, CircleCheck, CreditCard, Landmark, Repeat, SearchCheck, SearchX } from 'lucide-react-native';

import { buildCalendarSummary, summaryVariables } from '@finnit/core/calendar/summary';
import { fullDate, isDayKey, shortDate, todayKey, weekdayNames, type DayKey } from '@finnit/core/finance/dates';
import { requestErrorMessage } from '@finnit/core/graphql/request';
import {
  SUGGESTIONS_QUERY,
  deleteRecurring,
  dismissSuggestion,
  recurringErrorMessage,
  saveRecurring,
  setRecurringActive,
} from '@finnit/core/recurring/api';
import { accountOptions, applyExpenseFilters, kindOptions, parseExpenseFilters, type ExpenseFilters } from '@finnit/core/recurring/filters';
import { formOfSuggestion } from '@finnit/core/recurring/form';
import {
  applyPaymentFilters,
  parsePaymentFilters,
  paymentFilterChoices,
  paymentFilterParams,
  type PaymentFilters,
} from '@finnit/core/recurring/payment-filters';
import { RECURRING_QUERY, recurringData, recurringVariables, type RecurringResult } from '@finnit/core/recurring/request';
import { toSuggestionCard } from '@finnit/core/recurring/suggestions';
import { PAYMENTS_TABS, parseTab, type PaymentsTab } from '@finnit/core/recurring/tabs';
import { RECURRING_KINDS, type ApiRecurringSuggestion } from '@finnit/core/recurring/types';
import { buildRecurringView, type ExpenseItem, type PaymentItem, type RecurringData } from '@finnit/core/recurring/view';
import { DEFAULT_CURRENCY } from '@finnit/core/finance/money';
import { TwView } from '@finnit/ui-native/lib/tw';
import { RecurringCalendar } from '@finnit/ui-native/components/finance/recurring-calendar';
import { TourTarget } from '@finnit/ui-native/components/tour/tour-target';
import { Button } from '@finnit/ui-native/components/ui/button';
import { Collapsible } from '@finnit/ui-native/components/ui/collapsible';
import { CollapsibleHeading } from '@finnit/ui-native/components/ui/collapsible-heading';
import { EmptyState } from '@finnit/ui-native/components/ui/empty-state';
import { Icon } from '@finnit/ui-native/components/ui/icon';
import { Segmented } from '@finnit/ui-native/components/ui/segmented';
import { Select } from '@finnit/ui-native/components/ui/select';
import { Text } from '@finnit/ui-native/components/ui/text';
import { toast } from '@finnit/ui-native/components/ui/toaster';

import { MonthProgress, MonthsChart, SpendingBars } from '@/components/calendar/summary-charts';
import { ExpenseCard } from '@/components/recurring/expense-card';
import { ExpenseFiltersBar } from '@/components/recurring/expense-filters';
import { ExpenseFormSheet, type ExpenseFormSubject } from '@/components/recurring/expense-form-sheet';
import { PaymentFiltersBar } from '@/components/recurring/payment-filters-bar';
import { PaymentListItem } from '@/components/recurring/payment-list-item';
import { SuggestionCard } from '@/components/recurring/suggestion-card';
import { SummaryCard } from '@/components/recurring/summary-card';
import { usePaymentActions } from '@/components/recurring/use-payment-actions';
import { HeaderAddButton } from '@/components/shell/header-add-button';
import { Screen } from '@/components/shell/screen';
import { useGql } from '@/lib/graphql/runner';
import { useView } from '@/lib/graphql/use-view';
import { useLocalizer } from '@/lib/i18n/i18n-provider';
import { hrefParam } from '@/lib/nav/href';
import { emitTransactionsChanged, useOnTransactionsChanged } from '@/lib/transactions/events';
import { requestWidgetSync } from '@/lib/widget/sync';

const TEAL = '#00696e';
const GREEN = '#00a86b';
const PURPLE = '#6c72cb';
const ALL = 'all';

/** The summary's own filters: one account or kind (all by default). */
function narrowData(data: RecurringData, account: string, kind: string): RecurringData {
  if (account === ALL && kind === ALL) return data;
  const fits = (e: { accountId: string | null; kind: string }) =>
    (account === ALL || (e.accountId ?? 'none') === account) && (kind === ALL || e.kind === kind);
  return {
    ...data,
    payments: data.payments.filter((p) => fits(p.recurringExpense)),
    expenses: data.expenses.filter(fits),
  };
}

/**
 * Pagos: what is left to pay (with its calendar, folded under a heading),
 * the recurring expenses (create, edit, pause, delete, detail), the ones
 * found in the movements, and a summary of the month with charts. Replaces
 * the old "Pagos recurrentes" and "Calendario" (the web's /payments).
 */
export function PaymentsScreen() {
  const t = useTranslations();
  const tp = useTranslations('payments');
  const l = useLocalizer();
  const gql = useGql();
  const router = useRouter();
  const { width } = useWindowDimensions();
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
  const [busyKey, setBusyKey] = React.useState<string | null>(null);
  const [form, setForm] = React.useState<ExpenseFormSubject | null>(null);
  // Suggestions taken off the list (added or dismissed) until the next load.
  const [gone, setGone] = React.useState<ReadonlySet<string>>(new Set());
  const paymentActions = usePaymentActions({ today });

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
      setGone(new Set());
      reloadSuggestions({ requestPolicy: 'network-only' });
    }
    return Promise.all([
      period.refresh(),
      tab === 'recurring' ? list.refresh() : true,
      tab === 'summary' ? summary.refresh() : true,
    ]).then((loaded) => loaded.every(Boolean));
  };
  useOnTransactionsChanged(() => void refresh());

  const changed = () => {
    requestWidgetSync();
    // Upcoming payments change (Inicio shows them).
    emitTransactionsChanged();
  };

  function setPaymentFilter(next: PaymentFilters) {
    setPaymentFilters(next);
    router.setParams(paymentFilterParams(next));
  }

  const goTo = (href: string) => {
    setSelectedDay(null);
    router.setParams({ date: hrefParam(href, 'date') });
  };

  function openPayment(item: PaymentItem) {
    if (item.debtId) router.push({ pathname: '/planning/debts/[id]', params: { id: item.debtId } });
    else router.push({ pathname: '/payments/[expenseId]', params: { expenseId: item.expenseId } });
  }

  async function toggleActive(item: ExpenseItem) {
    setBusyKey(item.id);
    try {
      await setRecurringActive(item.id, !item.active, gql);
      toast.success(t(item.active ? 'recurring.toasts.paused' : 'recurring.toasts.resumed', { name: item.name }));
      changed();
    } catch (e) {
      toast.error(recurringErrorMessage(e, l.t));
    } finally {
      setBusyKey(null);
    }
  }

  function confirmDelete(item: ExpenseItem) {
    Alert.alert(tp('delete.title', { name: item.name }), tp('delete.description'), [
      { text: tp('delete.cancel'), style: 'cancel' },
      {
        text: tp('delete.confirm'),
        style: 'destructive',
        onPress: async () => {
          setBusyKey(item.id);
          try {
            await deleteRecurring(item.id, gql);
            toast.success(t('recurring.toasts.deleted', { name: item.name }));
            changed();
          } catch (e) {
            toast.error(recurringErrorMessage(e, l.t));
          } finally {
            setBusyKey(null);
          }
        },
      },
    ]);
  }

  async function addSuggestion(suggestion: ApiRecurringSuggestion) {
    setBusyKey(suggestion.fingerprint);
    try {
      const suggested = formOfSuggestion(suggestion);
      await saveRecurring(suggested, { mode: 'suggestion', fingerprint: suggestion.fingerprint, initial: suggested }, gql);
      setGone((current) => new Set(current).add(suggestion.fingerprint));
      toast.success(t('recurring.toasts.accepted', { name: suggestion.suggestedName }));
      changed();
    } catch (e) {
      toast.error(requestErrorMessage(e, l.t));
    } finally {
      setBusyKey(null);
    }
  }

  async function dismiss(suggestion: ApiRecurringSuggestion) {
    setGone((current) => new Set(current).add(suggestion.fingerprint));
    try {
      await dismissSuggestion(suggestion.fingerprint, gql);
      toast.success(t('recurring.toasts.dismissed', { name: suggestion.suggestedName }));
    } catch (e) {
      setGone((current) => {
        const next = new Set(current);
        next.delete(suggestion.fingerprint);
        return next;
      });
      toast.error(requestErrorMessage(e, l.t));
    }
  }

  // Pagos: the month's payments, narrowed by the day picked and the filters.
  const view = period.view;
  const dayPayments = view ? (selectedDay ? view.payments.filter((p) => p.day === selectedDay) : view.payments) : [];
  const shownPayments = applyPaymentFilters(dayPayments, paymentFilters);
  const choices = paymentFilterChoices(view?.payments ?? [], tp('filters.noAccount'));
  const cardDates = view ? (selectedDay ? view.cardDates.filter((c) => c.day === selectedDay) : view.cardDates) : [];
  const names = weekdayNames(l.locale);
  const periodName = selectedDay ? fullDate(selectedDay, l.locale) : (view?.periodLabel ?? '');

  // Recurrentes.
  const expenses = list.view?.view.expenses ?? [];
  const kinds = kindOptions(expenses, (kind) => t(`finance.recurringKinds.${kind}`));
  const accounts = accountOptions(expenses, t('calendar.summary.noAccount'), l.locale);
  const shownExpenses = applyExpenseFilters(expenses, expenseFilters, l.locale);

  // Resumen.
  const summaryData = summary.view ? narrowData(summary.view, summaryAccount, summaryKind) : null;
  const s = summaryData ? buildCalendarSummary(summaryData, today, l) : null;
  const cardWidth = Math.round(width * 0.72);

  const pendingSuggestions = (suggestions.data?.recurringSuggestions ?? []).filter((x) => !gone.has(x.fingerprint));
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
          onValueChange={(next: PaymentsTab) => router.setParams({ tab: next === 'payments' ? undefined : next })}
        />
      }
      loading={active.loading}
      error={active.error}
      refreshing={active.refreshing}
      onRefresh={refresh}
    >
      <TwView className="gap-5">
        {tab === 'payments' && view ? (
          <TwView className="gap-4">
            <TwView>
              <CollapsibleHeading
                title={calendarOpen ? view.periodLabel : `${view.periodLabel} · ${tp('calendar.show')}`}
                collapsed={!calendarOpen}
                onToggle={() => setCalendarOpen((open) => !open)}
              />
              <Collapsible open={calendarOpen}>
                <TourTarget id="calendar">
                  <RecurringCalendar
                    month={date}
                    events={view.events}
                    today={today}
                    selectedDay={selectedDay}
                    onSelectDay={setSelectedDay}
                    onPrevious={() => goTo(view.prevHref)}
                    onNext={() => goTo(view.nextHref)}
                    onToday={() => goTo(view.todayHref)}
                    title={view.periodLabel}
                    labels={{
                      weekdaysNarrow: names.map((n) => n.slice(0, 1).toUpperCase()),
                      previous: t('recurring.calendar.previous.month'),
                      next: t('recurring.calendar.next.month'),
                      today: t('recurring.calendar.today'),
                      eventCount: (count) => t('recurring.calendar.eventCount', { count }),
                    }}
                  />
                </TourTarget>
              </Collapsible>
            </TwView>
            <PaymentFiltersBar
              filters={paymentFilters}
              onChange={setPaymentFilter}
              kinds={choices.kinds}
              accounts={choices.accounts}
              count={shownPayments.length}
            />
            {selectedDay ? (
              <TwView className="flex-row items-center justify-between gap-2 px-1">
                <Text accessibilityRole="header" weight="bold" className="flex-1 text-base">
                  {t('recurring.panel.dayTitle', { date: fullDate(selectedDay, l.locale) })}
                </Text>
                <Button variant="ghost" size="sm" label={t('recurring.panel.showPeriod')} onPress={() => setSelectedDay(null)} />
              </TwView>
            ) : null}
            {cardDates.length > 0 && paymentFilters.kinds.length === 0 ? (
              <TwView className="gap-2">
                {cardDates.map((item) => (
                  <TwView key={item.id} className="flex-row items-center gap-3 rounded-card border border-outline bg-surface px-4 py-3">
                    <TwView className="size-9 items-center justify-center rounded-xl bg-brand-10">
                      <Icon icon={item.kind === 'payment' ? CalendarClock : CreditCard} size={18} color="--brand-ink" />
                    </TwView>
                    <TwView className="flex-1">
                      <Text weight="medium" className="text-sm">
                        {item.label}
                      </Text>
                      <Text className="text-xs text-on-surface-variant">{shortDate(item.day, l.locale)}</Text>
                    </TwView>
                  </TwView>
                ))}
              </TwView>
            ) : null}
            {shownPayments.length === 0 ? (
              <EmptyState
                icon={dayPayments.length > 0 ? SearchX : CalendarCheck}
                title={
                  dayPayments.length > 0 && (paymentFilters.q || paymentFilters.kinds.length || paymentFilters.accounts.length)
                    ? tp('empty.filtered')
                    : tp(paymentFilters.showPaid ? 'empty.all' : 'empty.pending', { period: periodName })
                }
              />
            ) : (
              <TwView className="gap-2">
                {shownPayments.map((item) => (
                  <PaymentListItem
                    key={item.key}
                    item={item}
                    busy={paymentActions.busyKey === item.key}
                    onAction={(action) => paymentActions.run(item, action)}
                    onOpen={() => openPayment(item)}
                  />
                ))}
              </TwView>
            )}
          </TwView>
        ) : null}

        {tab === 'recurring' && list.view ? (
          expenses.length === 0 ? (
            <EmptyState
              icon={Repeat}
              title={t('recurring.list.emptyTitle')}
              description={t('recurring.list.emptyDescription')}
              action={{ label: tp('actions.new'), onPress: () => setForm({ mode: 'create' }) }}
            />
          ) : (
            <TwView className="gap-4">
              <ExpenseFiltersBar filters={expenseFilters} onChange={setExpenseFilters} kinds={kinds} accounts={accounts} count={shownExpenses.length} />
              {shownExpenses.length === 0 ? (
                <EmptyState icon={SearchX} title={t('recurring.list.emptyFiltered')} />
              ) : (
                <TwView className="gap-3">
                  {shownExpenses.map((item) => (
                    <ExpenseCard
                      key={item.id}
                      item={item}
                      busy={busyKey === item.id}
                      onOpen={() => router.push({ pathname: '/payments/[expenseId]', params: { expenseId: item.id } })}
                      onEdit={() => setForm({ mode: 'edit', expense: item.expense })}
                      onToggleActive={() => void toggleActive(item)}
                      onDelete={() => confirmDelete(item)}
                    />
                  ))}
                </TwView>
              )}
            </TwView>
          )
        ) : null}

        {tab === 'suggestions' ? (
          suggestions.fetching && !suggestions.data ? (
            <Text className="py-6 text-center text-on-surface-variant">{t('recurring.suggestions.loading')}</Text>
          ) : suggestions.error ? (
            <TwView className="items-center gap-3 py-6">
              <Text className="text-center text-on-surface-variant">{t('recurring.suggestions.loadError')}</Text>
              <Button variant="outline" label={t('recurring.suggestions.retry')} onPress={() => reloadSuggestions({ requestPolicy: 'network-only' })} />
            </TwView>
          ) : pendingSuggestions.length === 0 ? (
            <EmptyState icon={SearchCheck} title={t('recurring.suggestions.empty')} />
          ) : (
            <TwView className="gap-3">
              <Text className="px-1 text-sm text-on-surface-variant">{t('recurring.suggestions.subtitle')}</Text>
              {pendingSuggestions.map((suggestion) => (
                <SuggestionCard
                  key={suggestion.fingerprint}
                  card={toSuggestionCard(suggestion, today, l)}
                  busy={busyKey === suggestion.fingerprint}
                  onAdd={() => void addSuggestion(suggestion)}
                  onDismiss={() => void dismiss(suggestion)}
                />
              ))}
            </TwView>
          )
        ) : null}

        {tab === 'summary' && s && summary.view ? (
          <TwView className="gap-4">
            <TwView className="flex-row gap-3">
              <TwView className="flex-1">
                <Select
                  label={tp('summaryFilters.account')}
                  options={[
                    { value: ALL, label: tp('summaryFilters.all') },
                    ...[...new Map(summary.view.payments.map((p) => [p.recurringExpense.accountId ?? 'none', p.recurringExpense.accountId])).keys()].map((id) => ({
                      value: id,
                      label: id === 'none' ? tp('filters.noAccount') : (summary.view!.accounts.find((a) => a.id === id)?.name ?? id),
                    })),
                  ]}
                  value={summaryAccount}
                  onValueChange={setSummaryAccount}
                  closeLabel={t('common.close')}
                />
              </TwView>
              <TwView className="flex-1">
                <Select
                  label={tp('summaryFilters.kind')}
                  options={[
                    { value: ALL, label: tp('summaryFilters.all') },
                    ...RECURRING_KINDS.filter((k) => summary.view!.payments.some((p) => p.recurringExpense.kind === k)).map((k) => ({
                      value: k,
                      label: t(`finance.recurringKinds.${k}`),
                    })),
                  ]}
                  value={summaryKind}
                  onValueChange={setSummaryKind}
                  closeLabel={t('common.close')}
                />
              </TwView>
            </TwView>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 12 }} snapToInterval={cardWidth + 12} decelerationRate="fast">
              <SummaryCard
                width={cardWidth}
                icon={CalendarClock}
                accent={TEAL}
                label={t('recurring.summary.toPay')}
                amount={s.totals.toPay}
                detail={t('recurring.summary.toPayDetail', { count: s.totals.toPayCount, period: s.monthLabel })}
              />
              <SummaryCard
                width={cardWidth}
                icon={CircleCheck}
                accent={GREEN}
                label={t('recurring.summary.paid')}
                amount={s.totals.paid}
                detail={t('recurring.summary.paidDetail', { count: s.totals.paidCount, period: s.monthLabel })}
              />
              <SummaryCard
                width={cardWidth}
                icon={Landmark}
                accent={PURPLE}
                label={t('recurring.summary.fixedMonthly')}
                amount={s.totals.fixedMonthly}
                detail={t('recurring.summary.fixedMonthlyDetail', { count: s.totals.activeCount })}
              />
            </ScrollView>
            <MonthsChart months={s.months} hasCardEstimate={s.hasCardEstimate} />
            <MonthProgress progress={s.progress} monthLabel={s.monthLabel} />
            <SpendingBars title={t('calendar.summary.byKindTitle')} bars={s.byKind} />
            <SpendingBars title={t('calendar.summary.byAccountTitle')} bars={s.byAccount} />
          </TwView>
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
            toast.success(t(created ? 'recurring.toasts.created' : 'recurring.toasts.updated', { name }));
            changed();
          }}
        />
      ) : null}
    </Screen>
  );
}
