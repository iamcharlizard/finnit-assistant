import { useTranslations } from 'use-intl';
import { Search } from 'lucide-react-native';

import {
  categoryCheck,
  selectCategory,
  type HistoryFilters as Filters,
} from '@finnit/core/history/filters';
import type { Option } from '@finnit/core/history/view';
import { rankOptions } from '@finnit/core/text/option-search';
import { TwView } from '@finnit/ui-native/lib/tw';
import { Button } from '@finnit/ui-native/components/ui/button';
import { Input } from '@finnit/ui-native/components/ui/input';

import { FilterCheckList, SelectAllToggle } from './filter-check-list';

/** Categories shown before "Ver todas". */
const FIRST_CATEGORIES = 8;

/** The filters' "Categorías" tab: a search, and parents that check their subcategories. */
export function CategoriesFilterTab({
  filters,
  categories,
  query,
  onQuery,
  showAll,
  onShowAll,
  onChange,
}: {
  filters: Filters;
  categories: Option[];
  query: string;
  onQuery: (query: string) => void;
  showAll: boolean;
  onShowAll: (showAll: boolean) => void;
  onChange: (next: Filters) => void;
}) {
  const t = useTranslations('history');
  const tf = useTranslations('history.filters');
  const searching = Boolean(query.trim());
  const matching = searching ? rankOptions(categories, query) : categories;
  const shown = showAll || searching ? matching : matching.slice(0, FIRST_CATEGORIES);
  return (
    <TwView className="gap-0.5">
      <Input
        icon={Search}
        value={query}
        onChangeText={onQuery}
        placeholder={t('categorySearch')}
        accessibilityLabel={t('categorySearch')}
        autoCorrect={false}
      />
      <FilterCheckList
        options={shown}
        header={
          <SelectAllToggle
            list={filters.categoryIds}
            onAll={() => onChange({ ...filters, categoryIds: undefined })}
            onNone={() => onChange({ ...filters, categoryIds: [] })}
          />
        }
        checked={(category) => categoryCheck(filters.categoryIds, category, categories)}
        onToggle={(category, on) =>
          onChange({
            ...filters,
            categoryIds: selectCategory(filters.categoryIds, category, on, categories),
          })
        }
      />
      {!searching && matching.length > FIRST_CATEGORIES ? (
        <TwView className="flex-row">
          <Button
            variant="ghost"
            size="sm"
            label={showAll ? tf('showFewer') : tf('showAll', { count: matching.length })}
            onPress={() => onShowAll(!showAll)}
          />
        </TwView>
      ) : null}
    </TwView>
  );
}
