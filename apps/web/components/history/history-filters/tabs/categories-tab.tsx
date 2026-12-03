'use client';

import { useTranslations } from 'next-intl';
import { Search } from 'lucide-react';

import { CheckboxRow } from '@finnit/ui/components/ui/checkbox-row';
import { InputWithIcon } from '@finnit/ui/components/ui/input-with-icon';

import {
  categoryCheck,
  selectCategory,
  type HistoryFilters as Filters,
} from '@finnit/core/history/filters';
import type { Option } from '@finnit/core/history/view';
import { rankOptions } from '@finnit/core/text/option-search';
import { SelectAllToggle } from '../components/select-all-toggle';

/** Categories shown before "Ver todas". */
const FIRST_CATEGORIES = 8;

/**
 * Categories, with a search; a parent checks its subcategories. The search
 * and "Ver todas" are kept by the panel, so they survive switching tabs.
 */
export function CategoriesTab({
  categories,
  selected,
  onChange,
  query,
  onQuery,
  allCategories,
  onAllCategories,
}: {
  categories: Option[];
  selected: Filters['categoryIds'];
  onChange: (next: Filters['categoryIds']) => void;
  query: string;
  onQuery: (query: string) => void;
  allCategories: boolean;
  onAllCategories: (all: boolean) => void;
}) {
  const t = useTranslations('history');
  const tf = useTranslations('history.filters');
  const matching = query.trim() ? rankOptions(categories, query) : categories;
  const shownCategories =
    allCategories || query.trim()
      ? matching
      : matching.slice(0, FIRST_CATEGORIES);

  return (
    <>
      <InputWithIcon
        iconLeft={Search}
        type="search"
        placeholder={t('categorySearch')}
        aria-label={t('categorySearch')}
        value={query}
        onChange={(e) => onQuery(e.target.value)}
        className="mb-1 min-h-10"
      />
      <SelectAllToggle
        list={selected}
        onAll={() => onChange(undefined)}
        onNone={() => onChange([])}
      />
      {shownCategories.map((category) => (
        <CheckboxRow
          key={category.value}
          label={category.label}
          checked={categoryCheck(selected, category, categories)}
          onChange={(on) =>
            onChange(selectCategory(selected, category, on, categories))
          }
        />
      ))}
      {!query.trim() && matching.length > FIRST_CATEGORIES ? (
        <button
          type="button"
          onClick={() => onAllCategories(!allCategories)}
          className="self-start rounded-md px-1 py-1 text-sm font-medium text-brand-ink outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring/50"
        >
          {allCategories
            ? tf('showFewer')
            : tf('showAll', { count: matching.length })}
        </button>
      ) : null}
    </>
  );
}
