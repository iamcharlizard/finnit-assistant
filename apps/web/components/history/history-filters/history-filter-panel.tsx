'use client';

import * as React from 'react';
import { useTranslations } from 'next-intl';

import {
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
} from '@finnit/ui/components/ui/tabs';

import type { DayKey } from '@finnit/core/finance/dates';
import {
  HISTORY_STATUSES,
  HISTORY_TYPES,
  hasRange,
  type HistoryFilters as Filters,
} from '@finnit/core/history/filters';
import type { Option } from '@finnit/core/history/view';
import { CategoriesTab } from './tabs/categories-tab';
import { ChecklistTab } from './tabs/checklist-tab';
import { DatesTab } from './tabs/dates-tab';

type Tab = 'accounts' | 'categories' | 'type' | 'status' | 'dates';

const TABS: Tab[] = ['accounts', 'categories', 'type', 'status', 'dates'];

/**
 * Everything the "Filtros" dropdown holds, one tab per group so none ends
 * up far below the others: accounts, categories (with a search; a parent
 * checks its subcategories) and types as checkboxes, every box checked
 * while the group doesn't narrow the list; and the dates (by month, the
 * whole history or a range). Every change applies at once.
 */
export function HistoryFilterPanel({
  filters,
  accounts,
  categories,
  today,
  onApply,
}: {
  filters: Filters;
  accounts: Option[];
  categories: Option[];
  today: DayKey;
  onApply: (next: Filters) => void;
}) {
  const t = useTranslations('history');
  const tf = useTranslations('history.filters');
  const [tab, setTab] = React.useState<Tab>('accounts');
  const [query, setQuery] = React.useState('');
  const [allCategories, setAllCategories] = React.useState(false);
  const dateMode = hasRange(filters)
    ? 'range'
    : filters.period === 'all'
      ? 'all'
      : 'month';

  const narrowed: Record<Tab, boolean> = {
    accounts: Boolean(filters.accountIds),
    categories: Boolean(filters.categoryIds),
    type: Boolean(filters.types),
    status: Boolean(filters.statuses),
    dates: dateMode !== 'month',
  };

  return (
    <Tabs
      value={tab}
      onValueChange={(value) => setTab(value as Tab)}
      className="min-h-0 flex-1 gap-2"
    >
      <TabsList className="mx-3 w-auto shrink-0">
        {TABS.map((key) => (
          <TabsTrigger key={key} value={key} className="flex-1 gap-1 px-2">
            {tf(key)}
            {narrowed[key] ? (
              <span
                aria-hidden
                className="size-1.5 shrink-0 rounded-full bg-brand"
              />
            ) : null}
          </TabsTrigger>
        ))}
      </TabsList>

      {/* A steady height, so switching tabs doesn't resize the dropdown. */}
      <div className="h-[min(22rem,calc(var(--radix-popover-content-available-height)-8rem))] min-h-40 overflow-y-auto px-3 pb-2">
        <TabsContent value="accounts" className="flex flex-col gap-0.5">
          <ChecklistTab
            options={accounts}
            selected={filters.accountIds}
            onChange={(accountIds) => onApply({ ...filters, accountIds })}
            withSelectAll
          />
        </TabsContent>

        <TabsContent value="categories" className="flex flex-col gap-0.5">
          <CategoriesTab
            categories={categories}
            selected={filters.categoryIds}
            onChange={(categoryIds) => onApply({ ...filters, categoryIds })}
            query={query}
            onQuery={setQuery}
            allCategories={allCategories}
            onAllCategories={setAllCategories}
          />
        </TabsContent>

        <TabsContent value="type" className="flex flex-col gap-0.5">
          <ChecklistTab
            options={HISTORY_TYPES.map((value) => ({
              value,
              label: t(`types.${value}`),
            }))}
            selected={filters.types}
            onChange={(types) => onApply({ ...filters, types })}
          />
        </TabsContent>

        <TabsContent value="status" className="flex flex-col gap-0.5">
          <ChecklistTab
            options={HISTORY_STATUSES.map((value) => ({
              value,
              label: t(`statuses.${value}`),
            }))}
            selected={filters.statuses}
            onChange={(statuses) => onApply({ ...filters, statuses })}
          />
        </TabsContent>

        <TabsContent value="dates" className="flex flex-col gap-1 pt-1">
          <DatesTab
            filters={filters}
            dateMode={dateMode}
            today={today}
            onApply={onApply}
          />
        </TabsContent>
      </div>
    </Tabs>
  );
}
