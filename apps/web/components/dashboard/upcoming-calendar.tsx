'use client';

import * as React from 'react';
import Link from 'next/link';
import { useTranslations } from 'next-intl';

import {
  RecurringCalendar,
  type RecurringCalendarLabels,
} from '@finnit/ui/components/finance/recurring-calendar';
import { Button } from '@finnit/ui/components/ui/button';
import { cn } from '@finnit/ui/lib/utils';

import {
  firstDayOf,
  fullDate,
  monthNames,
  monthOf,
  shiftMonth,
  todayKey,
  weekdayNames,
  type DayKey,
} from '@finnit/core/finance/dates';
import {
  applyPaymentFilters,
  DEFAULT_PAYMENT_FILTERS,
} from '@finnit/core/recurring/payment-filters';
import {
  RECURRING_QUERY,
  recurringData,
  recurringVariables,
  type RecurringResult,
} from '@finnit/core/recurring/request';
import {
  buildRecurringView,
  type RecurringScreenView,
} from '@finnit/core/recurring/view';
import { KindIcon } from '@/components/recurring/kind-icon';
import { PaymentStatusBadge } from '@/components/recurring/payment-status-badge';
import { gql } from '@/lib/graphql/client';
import { useLocalizer } from '@/lib/i18n/client';

type State =
  | { status: 'loading' }
  | { status: 'error' }
  | { status: 'ready'; view: RecurringScreenView };

/**
 * Inicio's "Próximos pagos" as a calendar: every payment of the month
 * (recurring and loans' installments), and beside it the day picked (today
 * at first) or, with no day, what is still to pay that month. Each payment
 * opens its day in "Pagos", where its actions are.
 */
export function UpcomingCalendar() {
  const l = useLocalizer();
  const { t, locale } = l;
  const td = useTranslations('dashboard');
  const today = todayKey();
  const [month, setMonth] = React.useState<DayKey>(today);
  const [selected, setSelected] = React.useState<DayKey | null>(today);
  const [state, setState] = React.useState<State>({ status: 'loading' });

  React.useEffect(() => {
    let live = true;
    gql<RecurringResult>(RECURRING_QUERY, recurringVariables('month', month))
      .then((data) => {
        if (!live) return;
        setState({
          status: 'ready',
          view: buildRecurringView(
            recurringData(data),
            { view: 'month', date: month, today },
            l,
          ),
        });
      })
      .catch(() => live && setState({ status: 'error' }));
    return () => {
      live = false;
    };
  }, [month, today, l]);

  const labels = React.useMemo<Partial<RecurringCalendarLabels>>(() => {
    const weekdays = weekdayNames(locale);
    return {
      today: t('recurring.calendar.today'),
      previous: t('recurring.calendar.previous.month'),
      next: t('recurring.calendar.next.month'),
      months: monthNames(locale),
      weekdays,
      weekdaysShort: weekdays.map((w) => w.slice(0, 3)),
      weekdaysNarrow: weekdays.map((w) => w.charAt(0).toUpperCase()),
      more: (count) => t('recurring.calendar.more', { count }),
      eventCount: (count) => t('recurring.calendar.eventCount', { count }),
      noEvents: t('recurring.calendar.noEvents'),
    };
  }, [t, locale]);

  const go = (delta: number) => {
    setSelected(null);
    setState({ status: 'loading' });
    setMonth(firstDayOf(shiftMonth(monthOf(month), delta)));
  };

  if (state.status === 'error') {
    return (
      <p role="alert" className="text-sm text-on-surface-variant">
        {t('errors.loadFailedTitle')}
      </p>
    );
  }
  const view = state.status === 'ready' ? state.view : null;
  const shown = view
    ? selected
      ? view.payments.filter((p) => p.day === selected)
      : applyPaymentFilters(view.payments, DEFAULT_PAYMENT_FILTERS)
    : [];

  return (
    <div
      className={cn(
        'flex flex-col gap-3',
        state.status === 'loading' && 'opacity-60',
      )}
    >
      <RecurringCalendar
        view="month"
        date={month}
        selectedDate={selected}
        today={today}
        events={view?.events ?? []}
        weekStartsOn={1}
        labels={labels}
        onSelectDate={(day) =>
          setSelected((current) => (current === day ? null : day))
        }
        onPrevious={() => go(-1)}
        onNext={() => go(1)}
        onToday={() => {
          setMonth(today);
          setSelected(today);
        }}
        onEventClick={(event) => setSelected(event.date)}
      />
      <div className="flex items-center justify-between gap-2 px-1">
        <h3 className="text-sm font-semibold text-on-background">
          {selected
            ? td('upcomingDay', { date: fullDate(selected, locale) })
            : td('upcomingMonth', { period: view?.periodLabel ?? '' })}
        </h3>
        {selected ? (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => setSelected(null)}
          >
            {td('upcomingShowMonth')}
          </Button>
        ) : null}
      </div>
      {view && shown.length === 0 ? (
        <p className="px-1 text-sm text-on-surface-variant">
          {selected ? td('upcomingDayEmpty') : td('upcomingMonthEmpty')}
        </p>
      ) : (
        <ul className="flex flex-col gap-2">
          {shown.map((item) => (
            <li key={item.key}>
              <Link
                href={`/payments?date=${item.day}`}
                className="flex items-center gap-3 rounded-2xl border border-outline bg-surface p-3 outline-none transition-colors hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring"
              >
                <KindIcon kind={item.kind} />
                <span className="flex min-w-0 flex-1 flex-col gap-1">
                  <span className="truncate text-sm font-medium text-on-background">
                    {item.name}
                  </span>
                  <span className="text-xs text-on-surface-variant">
                    {item.dateLabel}
                  </span>
                </span>
                <span className="flex flex-col items-end gap-1">
                  <span className="text-sm font-bold tabular-nums">
                    {item.amountLabel}
                  </span>
                  <PaymentStatusBadge
                    status={item.status}
                    overdue={item.overdue}
                    withoutExpense={item.paidWithoutExpense}
                  />
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
