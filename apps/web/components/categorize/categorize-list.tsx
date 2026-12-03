'use client';

import * as React from 'react';

import { Button } from '@finnit/ui/components/ui/button';
import { LabelSm } from '@finnit/ui/components/ui/typography';

import { useCategorizePages } from '@/hooks/use-categorize-pages';
import {
  useLoadMoreSentinel,
  useShownInUrl,
} from '@/hooks/use-load-more-sentinel';
import { SHOWN_PARAM, shownParam } from '@finnit/core/history/filters';
import type { ApiTransactionFilters } from '@finnit/core/categorize/filters';
import {
  isAllSelected,
  pruneSelection,
  reviewTargets,
  suggestionTargets,
  toggleAll,
  toggleSelection,
} from '@finnit/core/categorize/selection';
import type {
  CategorizeCategory,
  CategorizePageData,
} from '@finnit/core/categorize/types';
import { toCategorizeRow } from '@finnit/core/categorize/view';
import { indexCategories } from '@finnit/core/finance/categories';
import type { DayKey } from '@finnit/core/finance/dates';
import { groupByDay } from '@finnit/core/finance/transactions';
import { gql } from '@/lib/graphql/client';
import { useLocalizer } from '@/lib/i18n/client';
import { categoryOptions } from '@finnit/core/new-entry/options';
import { AiNotice } from './ai-notice';
import { CategorizeRow } from './categorize-row';
import { MoveBar } from './move-bar';
import { renameTransaction } from '@finnit/core/categorize/api';
import { CategorizeToolbar } from './categorize-toolbar';
import { useCategorizeActions } from './use-categorize-actions';

/**
 * "Por clasificar" in the history: the movements without a category,
 * grouped by day: select one or many, move them to a category, ask the AI
 * for suggestions and accept or reject them.
 */
export function CategorizeList({
  initial,
  filters,
  categories,
  today,
  empty,
  onChange,
}: {
  initial: CategorizePageData;
  /** The API's TransactionFilters of the list (the history's, in review). */
  filters: ApiTransactionFilters;
  categories: CategorizeCategory[];
  today: DayKey;
  /** Shown when nothing is left. */
  empty: React.ReactNode;
  /** Something was categorized (the page's counts and charts change). */
  onChange?: () => void;
}) {
  const l = useLocalizer();
  const { t, locale } = l;
  const pages = useCategorizePages(initial, filters);
  const { transactions, totalCount, hasNextPage, loading, error } = pages;
  useShownInUrl(transactions.length, shownParam, SHOWN_PARAM);
  // Infinite scroll, like the history.
  const sentinel = useLoadMoreSentinel(
    () => void pages.loadMore(),
    hasNextPage && !error && !loading,
  );
  const [selection, setSelection] = React.useState<ReadonlySet<string>>(
    () => new Set(),
  );

  const index = React.useMemo(() => indexCategories(categories), [categories]);
  const rows = React.useMemo(
    () => transactions.map((tx) => toCategorizeRow(tx, index, l)),
    [transactions, index, l],
  );
  const groups = React.useMemo(
    () => groupByDay(rows, today, locale),
    [rows, today, locale],
  );
  const pickerOptions = React.useMemo(
    () => categoryOptions(categories, 'any', locale),
    [categories, locale],
  );
  // Rows that left the list (after a reload) can't stay selected.
  const selected = React.useMemo(
    () => pruneSelection(selection, rows),
    [selection, rows],
  );
  const review = reviewTargets(rows, selected);

  const { busy, notice, dismissNotice, move, suggest, reviewMany } =
    useCategorizeActions({
      pages,
      rows,
      selected,
      clearSelection: () => setSelection(new Set()),
      onChange,
    });

  if (rows.length === 0) return <>{empty}</>;

  const suggestTargets = suggestionTargets(rows, selected);

  return (
    <div>
      <CategorizeToolbar
        allSelected={isAllSelected(rows, selected)}
        onToggleAll={() => setSelection(toggleAll(rows, selected))}
        shown={rows.length}
        total={totalCount}
        busy={busy !== null}
        canSuggest={suggestTargets.ids.length > 0}
        suggesting={busy === 'suggest'}
        onSuggest={suggest}
        reviewCount={review.length}
        onReviewAll={(action) => reviewMany(action, review, action)}
      />

      {notice ? <AiNotice message={notice} onDismiss={dismissNotice} /> : null}

      <div aria-busy={busy === 'suggest' || undefined}>
        {groups.map((group) => (
          <section key={group.day} className="mb-8">
            {/*
              Like the history's: the day stays under the toolbar until its
              last movement scrolls past (--history-day-top, useStickyTops).
            */}
            <div className="glass sticky top-[var(--history-day-top,12rem)] z-10 mb-3 flex items-baseline rounded-full border border-glass-border bg-glass px-4 py-2 shadow-elevation">
              <LabelSm as="h2" className="block">
                {group.heading}
              </LabelSm>
            </div>
            <div className="flex flex-col gap-2">
              {group.rows.map((row) => (
                <CategorizeRow
                  key={row.id}
                  row={row}
                  selected={selected.has(row.id)}
                  busy={busy !== null}
                  onSelectedChange={(checked) =>
                    setSelection(toggleSelection(selected, row.id, checked))
                  }
                  onReview={(action) =>
                    reviewMany(action, [row.id], `row:${row.id}`)
                  }
                  onRename={async (name) => {
                    const updated = await renameTransaction(
                      row.id,
                      { displayName: name, isPrivate: row.name.ownPrivate },
                      gql,
                    );
                    pages.merge([updated]);
                  }}
                  // A movement categorized there leaves the list (filters apply again).
                  onDetailChange={() => {
                    void pages.reload();
                    onChange?.();
                  }}
                />
              ))}
            </div>
          </section>
        ))}
      </div>

      {error ? (
        <p role="alert" className="mb-3 text-sm text-expense">
          {error}
        </p>
      ) : null}
      {hasNextPage ? (
        <div ref={sentinel} className="flex justify-center py-4">
          {loading ? (
            <p className="text-xs text-on-surface-variant" aria-live="polite">
              {t('common.loading')}
            </p>
          ) : error ? (
            <Button variant="outline" size="sm" onClick={pages.loadMore}>
              {t('common.retry')}
            </Button>
          ) : null}
        </div>
      ) : null}

      {selected.size > 0 ? (
        <MoveBar
          count={selected.size}
          categories={pickerOptions}
          busy={busy === 'move'}
          onMove={move}
          onClear={() => setSelection(new Set())}
        />
      ) : null}
    </div>
  );
}
