'use client';

import * as React from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { Search } from 'lucide-react';

import { Button } from '@finnit/ui/components/ui/button';
import { FilterChip } from '@finnit/ui/components/ui/filter-chip';
import { InputWithIcon } from '@finnit/ui/components/ui/input-with-icon';
import { cn } from '@finnit/ui/lib/utils';

import { HistoryMonth } from '@/components/history/history-month';
import { useDebouncedValue } from '@/hooks/use-debounced-value';
import type { DayKey } from '@finnit/core/finance/dates';
import {
  hasFilters,
  historyQuery,
  monthLinks,
  type HistoryFilters as Filters,
} from '@finnit/core/history/filters';
import type { Option } from '@finnit/core/history/view';
import { FiltersPopover } from './components/filters-popover';
import { ReviewToggle } from './components/review-toggle';
import { useFilterChips } from './use-filter-chips';

/**
 * The history's toolbar, fixed under the header while the list scrolls
 * (exactly where it starts, so it never moves; see useStickyTops): search
 * and the "Filtros" dropdown (accounts, categories, types and dates in
 * tabs, with the active count above the button); one removable chip per
 * group in use, and the month (‹ Noviembre 2026 ›). "Por clasificar"
 * switches the list to the movements without a category, to categorize them.
 * Every change updates the URL.
 */
export function HistoryFilters({
  filters,
  accounts,
  categories,
  today,
  aliasName,
  reviewCount,
}: {
  filters: Filters;
  accounts: Option[];
  categories: Option[];
  today: DayKey;
  /** The automatic name the list is filtered by (?alias=). */
  aliasName?: string | null;
  /** How many "Por clasificar" has with the other filters. */
  reviewCount: number;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const t = useTranslations('history');
  const tf = useTranslations('history.filters');
  const [search, setSearch] = React.useState(filters.search ?? '');
  const debouncedSearch = useDebouncedValue(search.trim(), 400);
  // Below @3xl the month goes in the chips row.
  const showMonth =
    Boolean(monthLinks(filters, today)) && filters.period !== 'all';

  const apply = React.useCallback(
    (next: Filters) => {
      router.replace(`${pathname}${historyQuery(next, today)}`, {
        scroll: false,
      });
    },
    [router, pathname, today],
  );

  React.useEffect(() => {
    if (debouncedSearch !== (filters.search ?? '')) {
      apply({ ...filters, search: debouncedSearch || undefined });
    }
  }, [debouncedSearch, filters, apply]);

  const chips = useFilterChips({
    filters,
    accounts,
    categories,
    today,
    aliasName,
    apply,
  });
  const clearAll = () => {
    setSearch('');
    apply({ period: filters.period });
  };

  return (
    <div
      // Measured by useStickyTops: the day headings stick below it.
      data-history-toolbar=""
      className="glass sticky top-[var(--history-top,6rem)] z-20 mb-6 flex flex-col gap-3 rounded-3xl border border-glass-border bg-surface/95 p-3 shadow-elevation backdrop-blur-xl"
    >
      <div className="flex items-center gap-2">
        <div role="search" className="min-w-0 flex-1">
          <InputWithIcon
            iconLeft={Search}
            type="search"
            placeholder={t('searchPlaceholder')}
            aria-label={t('searchLabel')}
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>
        <ReviewToggle
          active={Boolean(filters.review)}
          count={reviewCount}
          onToggle={() =>
            apply({ ...filters, review: filters.review ? undefined : true })
          }
        />
        <FiltersPopover
          filters={filters}
          accounts={accounts}
          categories={categories}
          today={today}
          onApply={apply}
          onClearAll={clearAll}
        />
      </div>

      {/*
        The filters in use, and the month (from @3xl it sits above the top
        categories instead, so it takes no row here).
      */}
      {chips.length > 0 || showMonth ? (
        <div
          className={cn(
            'flex flex-wrap items-center gap-2',
            // Only the month, which moves out of this row from @3xl: hide
            // the row there so it leaves no gap under the search.
            chips.length === 0 && '@3xl:hidden',
          )}
        >
          {chips.map((chip) => (
            <FilterChip
              key={chip.key}
              label={chip.label}
              removeLabel={tf('remove', { name: chip.label })}
              onRemove={chip.remove}
            />
          ))}
          {hasFilters(filters) ? (
            <Button type="button" variant="ghost" size="sm" onClick={clearAll}>
              {t('clearFilters')}
            </Button>
          ) : null}
          {showMonth ? (
            <div className="-my-1 ml-auto @3xl:hidden">
              <HistoryMonth filters={filters} today={today} />
            </div>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
