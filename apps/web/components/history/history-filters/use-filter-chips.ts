'use client';

import { useLocale, useTranslations } from 'next-intl';

import { monthOf, shortDate, type DayKey } from '@finnit/core/finance/dates';
import {
  hasRange,
  HISTORY_STATUSES,
  HISTORY_TYPES,
  withPeriod,
  type HistoryFilters as Filters,
} from '@finnit/core/history/filters';
import { selectionLabel, type Option } from '@finnit/core/history/view';
import { useLocalizer } from '@/lib/i18n/client';

export interface FilterChipItem {
  key: string;
  label: string;
  remove: () => void;
}

/** One removable chip per filter group in use. */
export function useFilterChips({
  filters,
  accounts,
  categories,
  today,
  aliasName,
  apply,
}: {
  filters: Filters;
  accounts: Option[];
  categories: Option[];
  today: DayKey;
  aliasName?: string | null;
  apply: (next: Filters) => void;
}): FilterChipItem[] {
  const locale = useLocale();
  const t = useTranslations('history');
  const tf = useTranslations('history.filters');
  const { t: tr } = useLocalizer();

  const typeOptions = HISTORY_TYPES.map((value) => ({
    value,
    label: t(`types.${value}`),
  }));
  const statusOptions = HISTORY_STATUSES.map((value) => ({
    value,
    label: t(`statuses.${value}`),
  }));
  const datesLabel = hasRange(filters)
    ? t('rangeLabel', {
        from: filters.from ? shortDate(filters.from, locale) : '…',
        to: filters.to ? shortDate(filters.to, locale) : '…',
      })
    : filters.period === 'all'
      ? t('allTime')
      : null;

  const chips: (FilterChipItem | null)[] = [
    filters.types
      ? {
          key: 'type',
          label: selectionLabel(tf('type'), filters.types, typeOptions, tr),
          remove: () => apply({ ...filters, types: undefined }),
        }
      : null,
    filters.statuses
      ? {
          key: 'status',
          label: selectionLabel(
            tf('status'),
            filters.statuses,
            statusOptions,
            tr,
          ),
          remove: () => apply({ ...filters, statuses: undefined }),
        }
      : null,
    filters.accountIds
      ? {
          key: 'accounts',
          label: selectionLabel(
            tf('accounts'),
            filters.accountIds,
            accounts,
            tr,
          ),
          remove: () => apply({ ...filters, accountIds: undefined }),
        }
      : null,
    filters.categoryIds
      ? {
          key: 'categories',
          label: selectionLabel(
            tf('categories'),
            filters.categoryIds,
            categories,
            tr,
          ),
          remove: () => apply({ ...filters, categoryIds: undefined }),
        }
      : null,
    datesLabel
      ? {
          key: 'dates',
          label: datesLabel,
          remove: () => apply(withPeriod(filters, monthOf(today))),
        }
      : null,
    filters.aliasId
      ? {
          key: 'alias',
          label: t('aliasFilter', { name: aliasName ?? '…' }),
          remove: () => apply({ ...filters, aliasId: undefined }),
        }
      : null,
  ];
  return chips.filter((chip): chip is FilterChipItem => chip !== null);
}
