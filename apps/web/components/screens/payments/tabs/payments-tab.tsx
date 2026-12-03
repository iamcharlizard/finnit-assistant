'use client';

import * as React from 'react';
import { CalendarDays, ChevronDown } from 'lucide-react';

import { Button } from '@finnit/ui/components/ui/button';
import { cn } from '@finnit/ui/lib/utils';

import { PaymentsCalendar } from '@/components/calendar/payments-calendar';
import { PaymentsFilterBar } from '@/components/payments/payments-filter-bar';
import { useLocalizer } from '@/lib/i18n/client';
import {
  applyPaymentFilters,
  paymentFilterChoices,
  type PaymentFilters,
} from '@finnit/core/recurring/payment-filters';
import type { RecurringScreenView } from '@finnit/core/recurring/view';

/** "Pagos": the month's payments, a calendar that folds away and the filters. */
export function PaymentsTab({
  calendar,
  filters,
  onFiltersChange,
  calendarOpen,
  onToggleCalendar,
}: {
  calendar: RecurringScreenView;
  filters: PaymentFilters;
  onFiltersChange: (next: PaymentFilters) => void;
  calendarOpen: boolean;
  onToggleCalendar: () => void;
}) {
  const { t } = useLocalizer();
  const choices = React.useMemo(
    () =>
      paymentFilterChoices(calendar.payments, t('payments.filters.noAccount')),
    [calendar.payments, t],
  );

  return (
    <>
      <Button
        type="button"
        variant="ghost"
        size="sm"
        aria-expanded={calendarOpen}
        onClick={onToggleCalendar}
        className="self-start"
      >
        <CalendarDays aria-hidden />
        {calendarOpen
          ? t('payments.calendar.hide')
          : t('payments.calendar.show')}
        <ChevronDown
          aria-hidden
          className={cn('transition-transform', calendarOpen && 'rotate-180')}
        />
      </Button>
      <PaymentsCalendar
        data={calendar}
        showCalendar={calendarOpen}
        listFilter={(items) => applyPaymentFilters(items, filters)}
        emptyText={
          calendar.payments.length > 0 &&
          applyPaymentFilters(calendar.payments, {
            ...filters,
            q: '',
            kinds: [],
            accounts: [],
          }).length > 0
            ? t('payments.empty.filtered')
            : t(
                filters.showPaid
                  ? 'payments.empty.all'
                  : 'payments.empty.pending',
                { period: calendar.periodLabel },
              )
        }
        toolbar={
          <PaymentsFilterBar
            filters={filters}
            onChange={onFiltersChange}
            kinds={choices.kinds}
            accounts={choices.accounts}
          />
        }
      />
    </>
  );
}
