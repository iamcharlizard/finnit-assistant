import { monthOf, type DayKey } from '../finance/dates';
import type { Translate } from '../i18n/translator';
import { withPeriod, type HistoryFilters } from './filters';
import { selectionLabel, type Option } from './view';

/** A filter in use, shown as a removable chip; `next` is the filters without it. */
export interface FilterChip {
  key: 'type' | 'status' | 'accounts' | 'categories' | 'dates' | 'alias';
  label: string;
  next: HistoryFilters;
}

/**
 * The history's chips (the web's and the app's toolbar): one per group in
 * use, in this order. `labels` are the groups' names, the dates' text
 * (null while the list shows a month) and the automatic name's.
 */
export function historyFilterChips(
  filters: HistoryFilters,
  options: {
    types: ReadonlyArray<Option>;
    statuses: ReadonlyArray<Option>;
    accounts: ReadonlyArray<Option>;
    categories: ReadonlyArray<Option>;
  },
  labels: {
    type: string;
    status: string;
    accounts: string;
    categories: string;
    dates: string | null;
    alias: string;
  },
  today: DayKey,
  t: Translate,
): FilterChip[] {
  const chips: FilterChip[] = [];
  if (filters.types)
    chips.push({
      key: 'type',
      label: selectionLabel(labels.type, filters.types, options.types, t),
      next: { ...filters, types: undefined },
    });
  if (filters.statuses)
    chips.push({
      key: 'status',
      label: selectionLabel(labels.status, filters.statuses, options.statuses, t),
      next: { ...filters, statuses: undefined },
    });
  if (filters.accountIds)
    chips.push({
      key: 'accounts',
      label: selectionLabel(labels.accounts, filters.accountIds, options.accounts, t),
      next: { ...filters, accountIds: undefined },
    });
  if (filters.categoryIds)
    chips.push({
      key: 'categories',
      label: selectionLabel(labels.categories, filters.categoryIds, options.categories, t),
      next: { ...filters, categoryIds: undefined },
    });
  if (labels.dates)
    chips.push({
      key: 'dates',
      label: labels.dates,
      next: withPeriod(filters, monthOf(today)),
    });
  if (filters.aliasId)
    chips.push({
      key: 'alias',
      label: labels.alias,
      next: { ...filters, aliasId: undefined },
    });
  return chips;
}
