'use client';

import { useTranslations } from 'next-intl';
import { ChevronDown, SlidersHorizontal } from 'lucide-react';

import { Button } from '@finnit/ui/components/ui/button';
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@finnit/ui/components/ui/popover';

import type { DayKey } from '@finnit/core/finance/dates';
import {
  activeFilterCount,
  hasFilters,
  type HistoryFilters as Filters,
} from '@finnit/core/history/filters';
import type { Option } from '@finnit/core/history/view';
import { HistoryFilterPanel } from '../history-filter-panel';

/** The "Filtros" button (with the active count above it) and its dropdown. */
export function FiltersPopover({
  filters,
  accounts,
  categories,
  today,
  onApply,
  onClearAll,
}: {
  filters: Filters;
  accounts: Option[];
  categories: Option[];
  today: DayKey;
  onApply: (next: Filters) => void;
  onClearAll: () => void;
}) {
  const t = useTranslations('history');
  const tf = useTranslations('history.filters');
  const count = activeFilterCount(filters);
  return (
    <Popover>
      <div className="relative shrink-0">
        <PopoverTrigger asChild>
          <Button
            variant="outline"
            className="min-h-12 data-[state=open]:border-brand/40 data-[state=open]:bg-brand/5"
            aria-label={t('moreFiltersLabel', { count })}
          >
            <SlidersHorizontal aria-hidden />
            <span className="hidden sm:inline">{t('moreFilters')}</span>
            <ChevronDown
              aria-hidden
              className="hidden text-on-surface-variant sm:block"
            />
          </Button>
        </PopoverTrigger>
        {count > 0 ? (
          <span
            aria-hidden
            className="pointer-events-none absolute -top-1.5 -right-1.5 flex size-5 items-center justify-center rounded-full bg-brand text-[11px] font-bold text-brand-foreground shadow-sm ring-2 ring-surface"
          >
            {count > 9 ? '9+' : count}
          </span>
        ) : null}
      </div>
      <PopoverContent
        align="end"
        className="flex max-h-[min(36rem,var(--radix-popover-content-available-height))] w-[min(26rem,calc(100vw-2rem))] flex-col gap-2 p-0"
      >
        <div className="flex items-center justify-between gap-2 px-4 pt-3">
          <p className="text-sm font-bold text-on-background">
            {t('moreFilters')}
          </p>
          <button
            type="button"
            disabled={!hasFilters(filters)}
            onClick={onClearAll}
            className="rounded-md px-1 py-1 text-sm font-medium text-brand-ink outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring/50 disabled:pointer-events-none disabled:opacity-40"
          >
            {tf('clearAll')}
          </button>
        </div>
        <HistoryFilterPanel
          filters={filters}
          accounts={accounts}
          categories={categories}
          today={today}
          onApply={onApply}
        />
      </PopoverContent>
    </Popover>
  );
}
