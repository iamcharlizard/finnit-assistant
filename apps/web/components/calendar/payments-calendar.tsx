'use client';

import * as React from 'react';
import { useRouter } from 'next/navigation';

import { RecurringCalendar } from '@finnit/ui/components/finance/recurring-calendar';
import { toast } from '@finnit/ui/components/ui/toaster';
import { cn } from '@finnit/ui/lib/utils';

import {
  ExpenseDialog,
  type ExpenseDialogSubject,
} from '@/components/recurring/expense-dialog';
import { PaymentList } from '@/components/recurring/payment-list';
import { longDate, shortDate } from '@finnit/core/finance/dates';
import { useLocalizer } from '@/lib/i18n/client';
import { calendarHref, inRange } from '@finnit/core/recurring/range';
import type {
  PaymentItem,
  RecurringScreenView,
} from '@finnit/core/recurring/view';

import { PaymentActionDialogs } from './payment-action-dialogs';
import { useCalendarLabels } from './use-calendar-labels';
import { usePaymentActions } from './use-payment-actions';

/**
 * The payments calendar (month, week or day) and, beside it, the period's
 * or the chosen day's payments with their actions (pay, skip, edit) and
 * the credit cards' cut-off and due dates.
 */
export function PaymentsCalendar({
  data,
  showCalendar = true,
  listFilter,
  toolbar,
  emptyText,
}: {
  data: RecurringScreenView;
  /** False: only the list (the calendar folded away). */
  showCalendar?: boolean;
  /** Narrows the list (the "Pagos" filter bar); the calendar keeps every payment. */
  listFilter?: (items: PaymentItem[]) => PaymentItem[];
  /** Above the list (the filter bar). */
  toolbar?: React.ReactNode;
  /** The list's empty text for the period (a day keeps its own). */
  emptyText?: string;
}) {
  const router = useRouter();
  const l = useLocalizer();
  const { t, locale } = l;
  const [pending, startTransition] = React.useTransition();
  const [selectedDay, setSelectedDay] = React.useState<string | null>(null);
  const [dialog, setDialog] = React.useState<ExpenseDialogSubject | null>(null);

  // A selection outside the visible period (after navigating) is dropped.
  const selected =
    selectedDay && inRange(selectedDay, data.range) ? selectedDay : null;
  const panelDay = data.view === 'day' ? data.date : selected;

  const navigate = (href: string) =>
    startTransition(() => router.push(href, { scroll: false }));
  const refresh = () => startTransition(() => router.refresh());

  const labels = useCalendarLabels(data.view);
  const actions = usePaymentActions(refresh);

  const dayPayments = panelDay
    ? data.payments.filter((p) => p.day === panelDay)
    : data.payments;
  const panelPayments = listFilter ? listFilter(dayPayments) : dayPayments;
  const panelCardDates = panelDay
    ? data.cardDates.filter((c) => c.day === panelDay)
    : data.cardDates;

  function editExpense(id: string) {
    const item = data.expenses.find((e) => e.id === id);
    if (item) setDialog({ mode: 'edit', expense: item.expense });
  }

  function onSaved(changed: boolean, name: string) {
    setDialog(null);
    if (!changed) {
      toast(t('recurring.toasts.noChanges'));
      return;
    }
    toast.success(t('recurring.toasts.updated', { name }));
    refresh();
  }

  const panelTitle = panelDay
    ? t('recurring.panel.dayTitle', {
        date: longDate(panelDay, data.today, locale),
      })
    : t('recurring.panel.periodTitle', { period: data.periodLabel });

  return (
    <>
      <div
        aria-busy={pending}
        className={cn(
          'grid gap-6 transition-opacity',
          // A week needs the full width for its seven columns of payments.
          showCalendar &&
            data.view !== 'week' &&
            '@3xl:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]',
          pending && 'opacity-60',
        )}
      >
        {showCalendar ? (
          <RecurringCalendar
            className="min-w-0 self-start"
            view={data.view}
            date={data.date}
            selectedDate={data.view === 'day' ? data.date : selected}
            today={data.today}
            events={data.events}
            weekStartsOn={1}
            labels={labels}
            onViewChange={(view) =>
              navigate(calendarHref({ view, date: selected ?? data.date }))
            }
            onSelectDate={(day) => {
              if (data.view === 'day' || !inRange(day, data.range)) {
                navigate(calendarHref({ view: data.view, date: day }));
                return;
              }
              setSelectedDay((current) => (current === day ? null : day));
            }}
            onPrevious={() => navigate(data.prevHref)}
            onNext={() => navigate(data.nextHref)}
            onToday={() => navigate(data.todayHref)}
            onEventClick={(event) => setSelectedDay(event.date)}
          />
        ) : null}

        <div className="flex min-w-0 flex-col gap-3">
          {toolbar}
          <PaymentList
            title={panelTitle}
            payments={panelPayments}
            cardDates={panelCardDates}
            emptyText={
              panelDay
                ? t('recurring.panel.emptyDay')
                : (emptyText ?? t('recurring.panel.emptyPeriod'))
            }
            busyKey={actions.busyKey}
            cardDateLabel={
              panelDay ? undefined : (item) => shortDate(item.day, locale)
            }
            onAction={actions.onPaymentAction}
            onEdit={(item) => editExpense(item.expenseId)}
            onShowPeriod={
              selected && data.view !== 'day'
                ? () => setSelectedDay(null)
                : undefined
            }
          />
        </div>
      </div>

      <PaymentActionDialogs
        actions={actions}
        today={data.today}
        accounts={data.accounts}
        categories={data.categories}
        onLinked={refresh}
      />
      {dialog ? (
        <ExpenseDialog
          subject={dialog}
          accounts={data.accounts}
          categories={data.categories}
          defaultCurrency={data.currency}
          onClose={() => setDialog(null)}
          onSaved={onSaved}
        />
      ) : null}
    </>
  );
}
