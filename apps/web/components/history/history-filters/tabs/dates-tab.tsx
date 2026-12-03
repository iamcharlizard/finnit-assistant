'use client';

import { useLocale, useTranslations } from 'next-intl';

import { DatePicker } from '@finnit/ui/components/ui/date-picker';
import { cn } from '@finnit/ui/lib/utils';

import { monthOf, type DayKey } from '@finnit/core/finance/dates';
import {
  withPeriod,
  type HistoryFilters as Filters,
} from '@finnit/core/history/filters';

/** The dates: by month, the whole history or a range. */
export function DatesTab({
  filters,
  dateMode,
  today,
  onApply,
}: {
  filters: Filters;
  dateMode: 'month' | 'all' | 'range';
  today: DayKey;
  onApply: (next: Filters) => void;
}) {
  const t = useTranslations('history');
  const tf = useTranslations('history.filters');
  const locale = useLocale();
  return (
    <>
      <div
        role="radiogroup"
        aria-label={tf('dates')}
        className="flex gap-1 rounded-full bg-track p-1"
      >
        {(['month', 'all'] as const).map((option) => (
          <button
            key={option}
            type="button"
            role="radio"
            aria-checked={dateMode === option}
            onClick={() =>
              onApply(
                withPeriod(filters, option === 'all' ? 'all' : monthOf(today)),
              )
            }
            className={cn(
              'flex min-h-9 flex-1 items-center justify-center rounded-full px-3 text-sm font-medium outline-none focus-visible:ring-2 focus-visible:ring-ring/50',
              dateMode === option
                ? 'bg-surface text-on-background shadow-sm'
                : 'text-on-surface-variant hover:text-on-background',
            )}
          >
            {option === 'all' ? tf('allTime') : tf('month')}
          </button>
        ))}
      </div>
      <p className="px-1 pt-2 text-xs font-medium text-on-surface-variant">
        {t('range')}
      </p>
      <div className="grid grid-cols-2 gap-2">
        <DatePicker
          aria-label={t('from')}
          placeholder={t('from')}
          value={filters.from}
          max={filters.to ?? today}
          locale={locale}
          displayFormat="d MMM yy"
          clearable
          clearLabel={t('clearDate')}
          onChange={(from) => onApply({ ...filters, from })}
        />
        <DatePicker
          aria-label={t('to')}
          placeholder={t('to')}
          value={filters.to}
          min={filters.from}
          max={today}
          locale={locale}
          displayFormat="d MMM yy"
          clearable
          clearLabel={t('clearDate')}
          onChange={(to) => onApply({ ...filters, to })}
        />
      </div>
    </>
  );
}
