import { ScrollView } from 'react-native';
import { useTranslations } from 'use-intl';

import type { DayKey } from '@finnit/core/finance/dates';
import {
  HISTORY_STATUSES,
  HISTORY_TYPES,
  hasFilters,
  isSelected,
  selectValues,
  type HistoryFilters as Filters,
  type HistoryStatus,
  type HistoryType,
} from '@finnit/core/history/filters';
import type { Option } from '@finnit/core/history/view';
import { TwView } from '@finnit/ui-native/lib/tw';
import { Button } from '@finnit/ui-native/components/ui/button';
import { Segmented } from '@finnit/ui-native/components/ui/segmented';
import { Sheet } from '@finnit/ui-native/components/ui/sheet';

import { CategoriesFilterTab } from './categories-filter-tab';
import { DatesFilterTab, dateModeOf } from './dates-filter-tab';
import { FilterCheckList, SelectAllToggle } from './filter-check-list';

export type FilterTab = 'accounts' | 'categories' | 'type' | 'status' | 'dates';
const TABS: FilterTab[] = ['accounts', 'categories', 'type', 'status', 'dates'];

/**
 * "Filtros": every filter in tabs (accounts, categories and types as
 * checkboxes, all checked while the group doesn't narrow the list; dates),
 * a dot on the tabs in use, and "Limpiar todo".
 */
export function HistoryFilterSheet({
  filters,
  accounts,
  categories,
  typeOptions,
  statusOptions,
  today,
  tab,
  onTab,
  categoryQuery,
  onCategoryQuery,
  allCategories,
  onAllCategories,
  onChange,
  onClearAll,
  onDismiss,
  onDone,
}: {
  filters: Filters;
  accounts: Option[];
  categories: Option[];
  typeOptions: { value: HistoryType; label: string }[];
  statusOptions: { value: HistoryStatus; label: string }[];
  today: DayKey;
  tab: FilterTab;
  onTab: (tab: FilterTab) => void;
  categoryQuery: string;
  onCategoryQuery: (query: string) => void;
  allCategories: boolean;
  onAllCategories: (all: boolean) => void;
  onChange: (next: Filters) => void;
  onClearAll: () => void;
  /** Closed by a swipe or the X. */
  onDismiss: () => void;
  /** "Listo". */
  onDone: () => void;
}) {
  const t = useTranslations('history');
  const tf = useTranslations('history.filters');
  const tc = useTranslations('common');
  const accountIds = accounts.map((a) => a.value);
  const narrowed: Record<FilterTab, boolean> = {
    accounts: Boolean(filters.accountIds),
    categories: Boolean(filters.categoryIds),
    type: Boolean(filters.types),
    status: Boolean(filters.statuses),
    dates: dateModeOf(filters) !== 'month',
  };

  return (
    <Sheet
      open
      onOpenChange={(value) => !value && onDismiss()}
      title={t('moreFilters')}
      closeLabel={tc('close')}
      // Always in view, right above the keyboard while searching.
      footer={<Button variant="secondary" label={tc('done')} onPress={onDone} className="w-full" />}
    >
      <TwView className="flex-row justify-end">
        <Button variant="ghost" size="sm" label={tf('clearAll')} disabled={!hasFilters(filters)} onPress={onClearAll} />
      </TwView>
      <Segmented
        options={TABS.map((key) => ({
          value: key,
          label: narrowed[key] ? `${tf(key)} •` : tf(key),
        }))}
        value={tab}
        onValueChange={onTab}
        accessibilityLabel={t('moreFilters')}
      />
      {/* A steady height, so switching tabs doesn't resize the sheet
          (shorter only while the keyboard is up). */}
      <ScrollView style={{ height: 380, flexShrink: 1 }} keyboardShouldPersistTaps="handled" keyboardDismissMode="interactive">
        {tab === 'accounts' ? (
          <FilterCheckList
            options={accounts}
            header={
              <SelectAllToggle
                list={filters.accountIds}
                onAll={() => onChange({ ...filters, accountIds: undefined })}
                onNone={() => onChange({ ...filters, accountIds: [] })}
              />
            }
            checked={(account) => isSelected(filters.accountIds, account.value)}
            onToggle={(account, on) =>
              onChange({ ...filters, accountIds: selectValues(filters.accountIds, [account.value], on, accountIds) })
            }
          />
        ) : null}
        {tab === 'categories' ? (
          <CategoriesFilterTab
            filters={filters}
            categories={categories}
            query={categoryQuery}
            onQuery={onCategoryQuery}
            showAll={allCategories}
            onShowAll={onAllCategories}
            onChange={onChange}
          />
        ) : null}
        {tab === 'type' ? (
          <FilterCheckList
            className="pt-2"
            options={typeOptions}
            checked={(option) => isSelected(filters.types, option.value)}
            onToggle={(option, on) =>
              onChange({ ...filters, types: selectValues(filters.types, [option.value], on, HISTORY_TYPES) })
            }
          />
        ) : null}
        {tab === 'status' ? (
          <FilterCheckList
            className="pt-2"
            options={statusOptions}
            checked={(option) => isSelected(filters.statuses, option.value)}
            onToggle={(option, on) =>
              onChange({ ...filters, statuses: selectValues(filters.statuses, [option.value], on, HISTORY_STATUSES) })
            }
          />
        ) : null}
        {tab === 'dates' ? <DatesFilterTab filters={filters} today={today} onChange={onChange} /> : null}
      </ScrollView>
    </Sheet>
  );
}
