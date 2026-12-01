'use client';

import * as React from 'react';
import { useRouter } from 'next/navigation';
import {
  CalendarClock,
  CalendarDays,
  ChartColumn,
  ChevronDown,
  CircleCheck,
  Landmark,
  ListChecks,
  Plus,
  Repeat,
  Sparkles,
} from 'lucide-react';

import { Button } from '@finnit/ui/components/ui/button';
import {
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
} from '@finnit/ui/components/ui/tabs';
import { toast } from '@finnit/ui/components/ui/toaster';
import { cn } from '@finnit/ui/lib/utils';

import {
  ConfirmDialog,
  type ConfirmRequest,
} from '@/components/admin/confirm-dialog';
import { MonthProgress } from '@/components/calendar/month-progress';
import { MonthsChart } from '@/components/calendar/months-chart';
import { PaymentsCalendar } from '@/components/calendar/payments-calendar';
import { SpendingBars } from '@/components/calendar/spending-bars';
import { NewDebtDialog } from '@/components/debts/new-debt-dialog';
import { PageHeader } from '@/components/page-header';
import { PaymentsFilterBar } from '@/components/payments/payments-filter-bar';
import {
  ExpenseDialog,
  type ExpenseDialogSubject,
} from '@/components/recurring/expense-dialog';
import { ExpenseList } from '@/components/recurring/expense-list';
import { RecurringDetailDialog } from '@/components/recurring/recurring-detail-dialog';
import { SelectField } from '@/components/recurring/select-field';
import { SuggestionsSection } from '@/components/recurring/suggestions-section';
import { SummaryCard } from '@/components/recurring/summary-card';
import { TabCount } from '@/components/recurring/tab-count';
import { useSessionUser } from '@/components/session-provider';
import { useRecurringSuggestions } from '@/hooks/use-recurring-suggestions';
import { gql } from '@/lib/graphql/client';
import { useLocalizer } from '@/lib/i18n/client';
import type { PaymentsPageData } from '@/lib/payments/load';
import {
  filterSummaryData,
  summaryChoices,
  type SummaryFilters,
} from '@/lib/payments/summary-filter';
import { buildCalendarSummary } from '@finnit/core/calendar/summary';
import { DEBTS_PATH } from '@finnit/core/debts/view';
import type { RecurringKind } from '@finnit/core/finance/types';
import {
  deleteRecurring,
  dismissSuggestion,
  recurringErrorMessage,
  setRecurringActive,
} from '@finnit/core/recurring/api';
import {
  withExpenseFilters,
  type ExpenseFilters,
} from '@finnit/core/recurring/filters';
import {
  applyPaymentFilters,
  paymentFilterChoices,
  paymentFilterParams,
  type PaymentFilters,
} from '@finnit/core/recurring/payment-filters';
import {
  PAYMENTS_TABS,
  parseTab,
  withTab,
  type PaymentsTab,
} from '@finnit/core/recurring/tabs';
import type { ApiRecurringSuggestion } from '@finnit/core/recurring/types';
import type { ExpenseItem, RecurringData } from '@finnit/core/recurring/view';

const TEAL = '#00696e';
const GREEN = '#00a86b';
const PURPLE = '#6c72cb';
const SUMMARY_CARD = 'w-[78%] shrink-0 snap-start sm:w-auto';
const TAB = 'flex-1 px-2 sm:flex-none sm:px-4';
const TAB_ICON = 'hidden sm:block';
const ALL = 'all';

/** Rewrites the URL's query (no navigation) so a reload keeps the state. */
function replaceSearch(search: string) {
  window.history.replaceState(null, '', `${window.location.pathname}${search}`);
}

/**
 * "Pagos": what is left to pay with its calendar (folds away) and a filter
 * bar; the recurring expenses (each with its detail); the ones detected in
 * the movements; and the summary of this month and the next ones.
 */
export function PaymentsScreen({
  data,
  initialTab,
  initialExpenseFilters,
  initialPaymentFilters,
}: {
  data: PaymentsPageData;
  initialTab: PaymentsTab;
  initialExpenseFilters: ExpenseFilters;
  initialPaymentFilters: PaymentFilters;
}) {
  const router = useRouter();
  const l = useLocalizer();
  const { t } = l;
  const { calendar } = data;
  const [, startTransition] = React.useTransition();
  const [tab, setTab] = React.useState(initialTab);
  const [calendarOpen, setCalendarOpen] = React.useState(true);
  const [paymentFilters, setPaymentFilters] = React.useState(
    initialPaymentFilters,
  );
  const [expenseFilters, setExpenseFilters] = React.useState(
    initialExpenseFilters,
  );
  const [summaryFilters, setSummaryFilters] = React.useState<SummaryFilters>({
    account: null,
    kind: null,
  });
  const [dialog, setDialog] = React.useState<ExpenseDialogSubject | null>(null);
  const [detail, setDetail] = React.useState<ExpenseItem | null>(null);
  const [loanFor, setLoanFor] = React.useState<ApiRecurringSuggestion | null>(
    null,
  );
  const [confirm, setConfirm] = React.useState<ConfirmRequest | null>(null);
  const [busyKey, setBusyKey] = React.useState<string | null>(null);
  const suggestions = useRecurringSuggestions(useSessionUser().id);

  const refresh = () => startTransition(() => router.refresh());
  const fail = (error: unknown) => toast.error(recurringErrorMessage(error, t));

  function changeTab(value: string) {
    const next = parseTab(PAYMENTS_TABS, value);
    setTab(next);
    replaceSearch(withTab(PAYMENTS_TABS, window.location.search, next));
  }

  function changePaymentFilters(next: PaymentFilters) {
    setPaymentFilters(next);
    const params = new URLSearchParams(window.location.search);
    for (const [key, value] of Object.entries(paymentFilterParams(next))) {
      if (value === undefined) params.delete(key);
      else params.set(key, value);
    }
    const query = params.toString();
    replaceSearch(query ? `?${query}` : '');
  }

  function changeExpenseFilters(next: ExpenseFilters) {
    setExpenseFilters(next);
    replaceSearch(withExpenseFilters(window.location.search, next));
  }

  // ── Pagos ────────────────────────────────────────────────────────────
  const choices = React.useMemo(
    () =>
      paymentFilterChoices(calendar.payments, t('payments.filters.noAccount')),
    [calendar.payments, t],
  );

  // ── Recurrentes ──────────────────────────────────────────────────────
  function editExpense(id: string) {
    const item = data.expenses.find((e) => e.id === id);
    if (item) setDialog({ mode: 'edit', expense: item.expense });
  }

  async function toggleActive(item: ExpenseItem) {
    setBusyKey(item.id);
    try {
      await setRecurringActive(item.id, !item.active, gql);
      toast.success(
        t(
          item.active ? 'recurring.toasts.paused' : 'recurring.toasts.resumed',
          { name: item.name },
        ),
      );
      refresh();
    } catch (error) {
      fail(error);
    } finally {
      setBusyKey(null);
    }
  }

  function askDelete(item: ExpenseItem) {
    setConfirm({
      title: t('recurring.delete.title', { name: item.name }),
      description: t('recurring.delete.description'),
      confirmLabel: t('recurring.delete.confirm'),
      destructive: true,
      onConfirm: async () => {
        setConfirm(null);
        setBusyKey(item.id);
        try {
          await deleteRecurring(item.id, gql);
          toast.success(t('recurring.toasts.deleted', { name: item.name }));
          refresh();
        } catch (error) {
          fail(error);
        } finally {
          setBusyKey(null);
        }
      },
    });
  }

  // ── Sugeridos ────────────────────────────────────────────────────────
  async function dismiss(suggestion: ApiRecurringSuggestion, index: number) {
    // Off the list right away; back in place if the API refuses.
    suggestions.remove(suggestion.fingerprint);
    try {
      await dismissSuggestion(suggestion.fingerprint, gql);
      toast.success(
        t('recurring.toasts.dismissed', { name: suggestion.suggestedName }),
      );
    } catch (error) {
      suggestions.restore(suggestion, index);
      fail(error);
    }
  }

  function onLoanSaved(id: string, name: string) {
    const suggestion = loanFor;
    setLoanFor(null);
    if (suggestion) suggestions.remove(suggestion.fingerprint);
    toast.success(t('recurring.toasts.acceptedAsLoan', { name }));
    router.push(`${DEBTS_PATH}/${id}`);
  }

  function onSaved(changed: boolean, name: string) {
    const subject = dialog;
    setDialog(null);
    if (!changed) {
      toast(t('recurring.toasts.noChanges'));
      return;
    }
    if (subject?.mode === 'suggestion') {
      suggestions.remove(subject.suggestion.fingerprint);
      toast.success(t('recurring.toasts.accepted', { name }));
    } else {
      toast.success(
        t(
          subject?.mode === 'edit'
            ? 'recurring.toasts.updated'
            : 'recurring.toasts.created',
          { name },
        ),
      );
    }
    refresh();
  }

  // ── Resumen ──────────────────────────────────────────────────────────
  const summaryOptions = React.useMemo(
    () => summaryChoices(data.summaryData, t('payments.filters.noAccount')),
    [data.summaryData, t],
  );
  const summary = React.useMemo(
    () =>
      buildCalendarSummary(
        filterSummaryData(data.summaryData, summaryFilters) as RecurringData,
        calendar.today,
        l,
      ),
    [data.summaryData, summaryFilters, calendar.today, l],
  );

  return (
    <div className="flex flex-col gap-8">
      <PageHeader
        title={t('pageTitles.payments')}
        subtitle={t('payments.help')}
        actions={
          <Button
            type="button"
            variant="secondary"
            onClick={() => setDialog({ mode: 'create' })}
          >
            <Plus aria-hidden /> {t('payments.actions.new')}
          </Button>
        }
      />

      <Tabs value={tab} onValueChange={changeTab} className="gap-5">
        <TabsList
          aria-label={t('payments.tabs.label')}
          className="w-full sm:w-fit"
        >
          <TabsTrigger value="payments" className={TAB}>
            <ListChecks aria-hidden className={TAB_ICON} />{' '}
            {t('payments.tabs.payments')}
          </TabsTrigger>
          <TabsTrigger value="recurring" className={TAB}>
            <Repeat aria-hidden className={TAB_ICON} />{' '}
            {t('payments.tabs.recurring')}
            <TabCount count={data.expenses.length} />
          </TabsTrigger>
          <TabsTrigger value="suggestions" className={TAB}>
            <Sparkles aria-hidden className={TAB_ICON} />{' '}
            {t('payments.tabs.suggestions')}
            {suggestions.state.status === 'ready' ? (
              <TabCount count={suggestions.state.items.length} highlight />
            ) : null}
          </TabsTrigger>
          <TabsTrigger value="summary" className={TAB}>
            <ChartColumn aria-hidden className={TAB_ICON} />{' '}
            {t('payments.tabs.summary')}
          </TabsTrigger>
        </TabsList>

        <TabsContent value="payments" className="flex flex-col gap-4">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            aria-expanded={calendarOpen}
            onClick={() => setCalendarOpen((open) => !open)}
            className="self-start"
          >
            <CalendarDays aria-hidden />
            {calendarOpen
              ? t('payments.calendar.hide')
              : t('payments.calendar.show')}
            <ChevronDown
              aria-hidden
              className={cn(
                'transition-transform',
                calendarOpen && 'rotate-180',
              )}
            />
          </Button>
          <PaymentsCalendar
            data={calendar}
            showCalendar={calendarOpen}
            listFilter={(items) => applyPaymentFilters(items, paymentFilters)}
            emptyText={
              calendar.payments.length > 0 &&
              applyPaymentFilters(calendar.payments, {
                ...paymentFilters,
                q: '',
                kinds: [],
                accounts: [],
              }).length > 0
                ? t('payments.empty.filtered')
                : t(
                    paymentFilters.showPaid
                      ? 'payments.empty.all'
                      : 'payments.empty.pending',
                    { period: calendar.periodLabel },
                  )
            }
            toolbar={
              <PaymentsFilterBar
                filters={paymentFilters}
                onChange={changePaymentFilters}
                kinds={choices.kinds}
                accounts={choices.accounts}
              />
            }
          />
        </TabsContent>

        <TabsContent value="recurring">
          <ExpenseList
            expenses={data.expenses}
            filters={expenseFilters}
            onFiltersChange={changeExpenseFilters}
            busyId={busyKey}
            onCreate={() => setDialog({ mode: 'create' })}
            onEdit={(item) => editExpense(item.id)}
            onToggleActive={toggleActive}
            onDelete={askDelete}
            onDetail={setDetail}
          />
        </TabsContent>

        <TabsContent value="suggestions">
          <SuggestionsSection
            state={suggestions.state}
            today={calendar.today}
            onRetry={() => void suggestions.reload()}
            onAdd={(suggestion) =>
              setDialog({ mode: 'suggestion', suggestion })
            }
            onLoan={setLoanFor}
            onDismiss={dismiss}
          />
        </TabsContent>

        <TabsContent value="summary" className="flex flex-col gap-6">
          <div className="grid gap-3 sm:grid-cols-2 @3xl:max-w-xl">
            <SelectField
              label={t('payments.summaryFilters.account')}
              value={summaryFilters.account ?? ALL}
              options={[
                { value: ALL, label: t('payments.summaryFilters.all') },
                ...summaryOptions.accounts,
              ]}
              onChange={(value) =>
                setSummaryFilters((f) => ({
                  ...f,
                  account: value === ALL ? null : value,
                }))
              }
            />
            <SelectField
              label={t('payments.summaryFilters.kind')}
              value={summaryFilters.kind ?? ALL}
              options={[
                { value: ALL, label: t('payments.summaryFilters.all') },
                ...summaryOptions.kinds.map((kind) => ({
                  value: kind,
                  label: t(`finance.recurringKinds.${kind}`),
                })),
              ]}
              onChange={(value) =>
                setSummaryFilters((f) => ({
                  ...f,
                  kind: value === ALL ? null : (value as RecurringKind),
                }))
              }
            />
          </div>
          {/* On phones the totals scroll sideways. */}
          <div className="-mx-4 flex snap-x snap-mandatory gap-3 overflow-x-auto px-4 [scrollbar-width:none] sm:mx-0 sm:grid sm:grid-cols-3 sm:overflow-visible sm:px-0">
            <SummaryCard
              className={SUMMARY_CARD}
              icon={CalendarClock}
              accent={TEAL}
              label={t('recurring.summary.toPay')}
              amount={summary.totals.toPay}
              detail={t('recurring.summary.toPayDetail', {
                count: summary.totals.toPayCount,
                period: summary.monthLabel,
              })}
            />
            <SummaryCard
              className={SUMMARY_CARD}
              icon={CircleCheck}
              accent={GREEN}
              label={t('recurring.summary.paid')}
              amount={summary.totals.paid}
              detail={t('recurring.summary.paidDetail', {
                count: summary.totals.paidCount,
                period: summary.monthLabel,
              })}
            />
            <SummaryCard
              className={SUMMARY_CARD}
              icon={Landmark}
              accent={PURPLE}
              label={t('recurring.summary.fixedMonthly')}
              amount={summary.totals.fixedMonthly}
              detail={t('recurring.summary.fixedMonthlyDetail', {
                count: summary.totals.activeCount,
              })}
            />
          </div>
          <div className="grid gap-6 @4xl:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
            <MonthsChart
              months={summary.months}
              hasCardEstimate={summary.hasCardEstimate}
            />
            <MonthProgress
              progress={summary.progress}
              monthLabel={summary.monthLabel}
            />
          </div>
          <div className="grid gap-6 @3xl:grid-cols-2">
            <SpendingBars
              title={t('calendar.summary.byKindTitle')}
              bars={summary.byKind}
            />
            <SpendingBars
              title={t('calendar.summary.byAccountTitle')}
              bars={summary.byAccount}
            />
          </div>
        </TabsContent>
      </Tabs>

      {dialog ? (
        <ExpenseDialog
          subject={dialog}
          accounts={calendar.accounts}
          categories={calendar.categories}
          defaultCurrency={calendar.currency}
          onClose={() => setDialog(null)}
          onSaved={onSaved}
          onSwitchToLoan={
            dialog.mode === 'suggestion'
              ? () => {
                  setLoanFor(dialog.suggestion);
                  setDialog(null);
                }
              : undefined
          }
        />
      ) : null}
      {detail ? (
        <RecurringDetailDialog
          expenseId={detail.id}
          name={detail.name}
          onClose={() => setDetail(null)}
        />
      ) : null}
      {loanFor ? (
        <NewDebtDialog
          fingerprint={loanFor.fingerprint}
          accounts={calendar.accounts}
          categories={calendar.categories}
          today={calendar.today}
          onClose={() => setLoanFor(null)}
          onSaved={onLoanSaved}
        />
      ) : null}
      <ConfirmDialog request={confirm} onClose={() => setConfirm(null)} />
    </div>
  );
}
