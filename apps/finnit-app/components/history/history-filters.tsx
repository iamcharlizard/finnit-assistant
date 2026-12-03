import * as React from 'react';
import { useTranslations } from 'use-intl';
import { Search, SlidersHorizontal, Tags } from 'lucide-react-native';

import { shortDate, type DayKey } from '@finnit/core/finance/dates';
import { historyFilterChips } from '@finnit/core/history/filter-chips';
import {
  HISTORY_STATUSES,
  HISTORY_TYPES,
  activeFilterCount,
  hasRange,
  type HistoryFilters as Filters,
} from '@finnit/core/history/filters';
import type { Option } from '@finnit/core/history/view';
import { cn } from '@finnit/ui-native/lib/utils';
import { TwPressable, TwView } from '@finnit/ui-native/lib/tw';
import { Icon } from '@finnit/ui-native/components/ui/icon';
import { Input } from '@finnit/ui-native/components/ui/input';
import { FilterChip } from '@finnit/ui-native/components/ui/filter-chip';
import { Text } from '@finnit/ui-native/components/ui/text';

import { useLocale, useLocalizer } from '@/lib/i18n/i18n-provider';
import { HistoryFilterSheet, type FilterTab } from './history-filter-sheet';

/**
 * The history's toolbar (the web's HistoryFilters): search and "Filtros",
 * with the active count above it, which opens one sheet with every filter
 * in tabs (accounts, categories and types as checkboxes, all checked while
 * the group doesn't narrow the list; dates); one removable chip per group
 * in use, with the month at the end of the same row. Every change updates
 * the route params.
 */
export function HistoryFilters({
  filters,
  accounts,
  categories,
  today,
  aliasName,
  reviewCount,
  onChange,
}: {
  filters: Filters;
  accounts: Option[];
  categories: Option[];
  today: DayKey;
  aliasName?: string | null;
  /** How many "Por clasificar" has with the other filters. */
  reviewCount: number;
  onChange: (next: Filters) => void;
}) {
  const t = useTranslations('history');
  const tf = useTranslations('history.filters');
  const { locale } = useLocale();
  const [search, setSearch] = React.useState(filters.search ?? '');
  const [open, setOpen] = React.useState(false);
  const [tab, setTab] = React.useState<FilterTab>('accounts');
  const { t: tr } = useLocalizer();
  const [categoryQuery, setCategoryQuery] = React.useState('');
  const [allCategories, setAllCategories] = React.useState(false);
  const count = activeFilterCount(filters);

  // Search 400 ms after the last keystroke, like the web.
  React.useEffect(() => {
    const value = search.trim();
    if (value === (filters.search ?? '')) return;
    const timer = setTimeout(
      () => onChange({ ...filters, search: value || undefined }),
      400,
    );
    return () => clearTimeout(timer);
  }, [search, filters, onChange]);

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
  const chips = historyFilterChips(
    filters,
    { types: typeOptions, statuses: statusOptions, accounts, categories },
    {
      type: tf('type'),
      status: tf('status'),
      accounts: tf('accounts'),
      categories: tf('categories'),
      dates: datesLabel,
      alias: t('aliasFilter', { name: aliasName ?? '…' }),
    },
    today,
    tr,
  );

  const clearAll = () => {
    setSearch('');
    onChange({ period: filters.period });
  };

  return (
    <TwView className="gap-3 rounded-3xl border border-glass-border bg-surface-95 p-3">
      <TwView className="flex-row items-center gap-2">
        <TwView className="min-w-0 flex-1">
          <Input
            icon={Search}
            value={search}
            onChangeText={setSearch}
            placeholder={t('searchPlaceholder')}
            accessibilityLabel={t('searchLabel')}
            returnKeyType="search"
            autoCorrect={false}
            className="min-h-12"
          />
        </TwView>
        <TwPressable
          accessibilityRole="button"
          accessibilityState={{ selected: Boolean(filters.review) }}
          accessibilityLabel={t('review.label', { count: reviewCount })}
          onPress={() =>
            onChange({ ...filters, review: filters.review ? undefined : true })
          }
          className={cn(
            'min-h-12 flex-row items-center gap-1.5 rounded-button border px-3',
            filters.review ? 'border-brand-40 bg-brand-10' : 'border-outline',
          )}
        >
          <Icon
            icon={Tags}
            size={18}
            color={filters.review ? '--brand-ink' : undefined}
          />
          <TwView
            className={cn(
              'rounded-full px-1.5',
              reviewCount > 0 ? 'bg-brand' : 'bg-muted',
            )}
          >
            <Text
              weight="bold"
              className={cn(
                'text-[11px]',
                reviewCount > 0
                  ? 'text-brand-foreground'
                  : 'text-on-surface-variant',
              )}
            >
              {reviewCount > 999 ? '999+' : String(reviewCount)}
            </Text>
          </TwView>
        </TwPressable>
        <TwView>
          <TwPressable
            accessibilityRole="button"
            accessibilityLabel={t('moreFiltersLabel', { count })}
            onPress={() => setOpen(true)}
            className="min-h-12 flex-row items-center rounded-button border border-outline px-4"
          >
            <Icon icon={SlidersHorizontal} size={18} />
          </TwPressable>
          {count > 0 ? (
            <TwView
              pointerEvents="none"
              className="absolute -right-1.5 -top-1.5 size-5 items-center justify-center rounded-full border-2 border-surface bg-brand"
            >
              <Text weight="bold" className="text-[10px] text-brand-foreground">
                {count > 9 ? '9+' : String(count)}
              </Text>
            </TwView>
          ) : null}
        </TwView>
      </TwView>

      {/* The filters in use, and the month at the end of the same row. */}
      {chips.length > 0 ? (
        <TwView className="flex-row flex-wrap items-center gap-2">
          {chips.map((chip) => (
            <FilterChip
              key={chip.key}
              label={chip.label}
              removeLabel={tf('remove', { name: chip.label })}
              onRemove={() => onChange(chip.next)}
            />
          ))}
        </TwView>
      ) : null}

      {open ? (
        <HistoryFilterSheet
          filters={filters}
          accounts={accounts}
          categories={categories}
          typeOptions={typeOptions}
          statusOptions={statusOptions}
          today={today}
          tab={tab}
          onTab={setTab}
          categoryQuery={categoryQuery}
          onCategoryQuery={setCategoryQuery}
          allCategories={allCategories}
          onAllCategories={setAllCategories}
          onChange={onChange}
          onClearAll={clearAll}
          onDismiss={() => {
            setOpen(false);
            setCategoryQuery('');
          }}
          onDone={() => setOpen(false)}
        />
      ) : null}
    </TwView>
  );
}
