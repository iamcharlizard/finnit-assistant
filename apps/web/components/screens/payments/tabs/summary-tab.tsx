'use client';

import * as React from 'react';
import { CalendarClock, CircleCheck, Landmark } from 'lucide-react';

import { MonthProgress } from '@/components/calendar/month-progress';
import { MonthsChart } from '@/components/calendar/months-chart';
import { SpendingBars } from '@/components/calendar/spending-bars';
import { SelectField } from '@/components/recurring/select-field';
import { SummaryCard } from '@/components/recurring/summary-card';
import { useLocalizer } from '@/lib/i18n/client';
import type { PaymentsPageData } from '@/lib/payments/load';
import {
  filterSummaryData,
  summaryChoices,
  type SummaryFilters,
} from '@/lib/payments/summary-filter';
import { buildCalendarSummary } from '@finnit/core/calendar/summary';
import type { RecurringKind } from '@finnit/core/finance/types';
import type { RecurringData } from '@finnit/core/recurring/view';

const TEAL = '#00696e';
const GREEN = '#00a86b';
const PURPLE = '#6c72cb';
const SUMMARY_CARD = 'w-[78%] shrink-0 snap-start sm:w-auto';
const ALL = 'all';

/** "Resumen": this month's and the next ones' totals and charts. */
export function SummaryTab({
  summaryData,
  today,
  filters,
  onFiltersChange,
}: {
  summaryData: PaymentsPageData['summaryData'];
  today: string;
  filters: SummaryFilters;
  onFiltersChange: React.Dispatch<React.SetStateAction<SummaryFilters>>;
}) {
  const l = useLocalizer();
  const { t } = l;
  const options = React.useMemo(
    () => summaryChoices(summaryData, t('payments.filters.noAccount')),
    [summaryData, t],
  );
  const summary = React.useMemo(
    () =>
      buildCalendarSummary(
        filterSummaryData(summaryData, filters) as RecurringData,
        today,
        l,
      ),
    [summaryData, filters, today, l],
  );

  return (
    <>
      <div className="grid gap-3 sm:grid-cols-2 @3xl:max-w-xl">
        <SelectField
          label={t('payments.summaryFilters.account')}
          value={filters.account ?? ALL}
          options={[
            { value: ALL, label: t('payments.summaryFilters.all') },
            ...options.accounts,
          ]}
          onChange={(value) =>
            onFiltersChange((f) => ({
              ...f,
              account: value === ALL ? null : value,
            }))
          }
        />
        <SelectField
          label={t('payments.summaryFilters.kind')}
          value={filters.kind ?? ALL}
          options={[
            { value: ALL, label: t('payments.summaryFilters.all') },
            ...options.kinds.map((kind) => ({
              value: kind,
              label: t(`finance.recurringKinds.${kind}`),
            })),
          ]}
          onChange={(value) =>
            onFiltersChange((f) => ({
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
    </>
  );
}
