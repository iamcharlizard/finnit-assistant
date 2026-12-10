import * as React from 'react';

import {
  categorize,
  categorizeErrorMessage,
  fetchPage,
  reviewSuggestions,
  suggestCategories,
} from '@finnit/core/categorize/api';
import type { ApiTransactionFilters } from '@finnit/core/categorize/filters';
import {
  SUGGEST_MAX,
  isAllSelected,
  pruneSelection,
  reviewTargets,
  selectedIds,
  suggestionOutcome,
  suggestionTargets,
  toggleAll,
  toggleSelection,
} from '@finnit/core/categorize/selection';
import type {
  CategorizePageData,
  CategorizeTransaction,
} from '@finnit/core/categorize/types';
import {
  appendPage,
  mergeTransactions,
  toCategorizeRow,
} from '@finnit/core/categorize/view';
import { indexCategories } from '@finnit/core/finance/categories';
import type { DayKey } from '@finnit/core/finance/dates';
import { groupByDay } from '@finnit/core/finance/transactions';
import type { EntryCategory } from '@finnit/core/new-entry/graphql';
import { categoryOptions } from '@finnit/core/new-entry/options';
import { TwView } from '@finnit/ui-native/lib/tw';
import { Button } from '@finnit/ui-native/components/ui/button';
import { toast } from '@finnit/ui-native/components/ui/toaster';
import { LabelSm } from '@finnit/ui-native/components/ui/typography';

import { MoveBar } from '@/components/categorize/move-sheet';
import { useOnScrollEnd } from '@/components/shell/screen-scroll';
import { toastError, toastSaved } from '@/lib/feedback/toasts';
import { useGql } from '@/lib/graphql/runner';
import { useLocalizer } from '@/lib/i18n/i18n-provider';
import { ReviewRow } from './review-row';
import { ReviewToolbar } from './review-toolbar';

type Busy = 'move' | 'suggest' | 'review' | null;

/**
 * "Por clasificar" in the history: the movements without a category, to
 * pick and move to a category, ask the AI and review its suggestions. Mount
 * it again (React key) when the filters change.
 */
export function ReviewList({
  initial,
  filters,
  categories,
  today,
  empty,
  onChange,
}: {
  initial: CategorizePageData;
  filters: ApiTransactionFilters;
  categories: EntryCategory[];
  today: DayKey;
  empty: React.ReactNode;
  /** Something was categorized (counts and charts change). */
  onChange: () => void;
}) {
  const l = useLocalizer();
  const { t, locale } = l;
  const gql = useGql();
  const [page, setPage] = React.useState<CategorizePageData>(initial);
  // A refresh of the screen brings a new first page. With the same filters
  // and more rows loaded, those stay until they come back (the effect
  // below), so the list doesn't shrink and the scroll doesn't jump up.
  const [seed, setSeed] = React.useState(initial);
  const filtersKey = JSON.stringify(filters);
  const [seedFilters, setSeedFilters] = React.useState(filtersKey);
  const [reloadRows, setReloadRows] = React.useState(0);
  if (seed !== initial) {
    setSeed(initial);
    setSeedFilters(filtersKey);
    const loadedRows = page.transactions.length;
    if (seedFilters === filtersKey && initial.hasNextPage && loadedRows > initial.transactions.length) {
      setReloadRows(loadedRows);
    } else {
      setReloadRows(0);
      setPage(initial);
    }
  }
  const [selection, setSelection] = React.useState<ReadonlySet<string>>(
    () => new Set(),
  );
  const [busy, setBusy] = React.useState<Busy>(null);
  const [loadingMore, setLoadingMore] = React.useState(false);
  React.useEffect(() => {
    if (reloadRows === 0) return;
    let live = true;
    fetchPage(filters, { loaded: reloadRows }, gql)
      .then((next) => live && setPage(next))
      .catch(() => live && setPage(initial));
    return () => {
      live = false;
    };
    // Only when a refresh asks for the loaded rows again.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [seed, reloadRows]);
  const index = React.useMemo(() => indexCategories(categories), [categories]);
  const rows = React.useMemo(
    () => page.transactions.map((tx) => toCategorizeRow(tx, index, l)),
    [page, index, l],
  );
  const groups = React.useMemo(
    () => groupByDay(rows, today, locale),
    [rows, today, locale],
  );
  const options = React.useMemo(
    () =>
      categoryOptions(categories, 'any', locale).map((o) => ({
        value: o.value,
        label: o.label,
        hint: o.group && o.group !== o.label ? o.group : undefined,
      })),
    [categories, locale],
  );
  const selected = React.useMemo(
    () => pruneSelection(selection, rows),
    [selection, rows],
  );
  const review = reviewTargets(rows, selected);

  const reload = async () => {
    setPage(
      await fetchPage(filters, { loaded: page.transactions.length }, gql),
    );
    onChange();
  };

  const merge = (updates: readonly CategorizeTransaction[]) =>
    setPage((current) => ({
      ...current,
      transactions: mergeTransactions(current.transactions, updates),
    }));

  /** Runs `action`; `failed` is what the error toast says didn't work. */
  async function run(kind: Exclude<Busy, null>, failed: string, action: () => Promise<void>) {
    if (busy) return;
    setBusy(kind);
    try {
      await action();
    } catch (e) {
      toastError(failed, e, t, categorizeErrorMessage);
    } finally {
      setBusy(null);
    }
  }

  const move = (categoryId: string, remember: boolean) =>
    run('move', t('categorize.toasts.categorizeFailed'), async () => {
      const changed = await categorize(
        selectedIds(rows, selected),
        categoryId,
        remember,
        gql,
      );
      setSelection(new Set());
      await reload();
      toastSaved(t('categorize.toasts.categorized', { count: changed }), t);
    });

  const suggest = () =>
    run('suggest', t('categorize.toasts.suggestFailed'), async () => {
      const { ids, truncated } = suggestionTargets(rows, selected);
      const returned = await suggestCategories(ids, gql);
      merge(returned);
      const outcome = suggestionOutcome(ids, returned);
      // One toast: only the first ones were sent, or the AI is out.
      const tooMany = truncated ? t('categorize.tooMany', { max: SUGGEST_MAX }) : undefined;
      if (outcome.unavailable) toast.warning(t('categorize.aiUnavailable'));
      else if (tooMany)
        toast.warning(t('categorize.toasts.suggested', { count: outcome.suggested }), { description: tooMany });
      else toast.success(t('categorize.toasts.suggested', { count: outcome.suggested }));
    });

  const reviewMany = (action: 'accept' | 'reject', ids: string[]) =>
    run(
      'review',
      t(action === 'accept' ? 'categorize.toasts.acceptFailed' : 'categorize.toasts.rejectFailed'),
      async () => {
        const count = await reviewSuggestions(action, ids, gql);
        await reload();
        toastSaved(
          t(
            action === 'accept'
              ? 'categorize.toasts.accepted'
              : 'categorize.toasts.rejected',
            { count },
          ),
          t,
        );
      },
    );

  // Infinite scroll, like the history.
  useOnScrollEnd(() => void loadMore());

  async function loadMore() {
    if (!page.hasNextPage || loadingMore) return;
    setLoadingMore(true);
    try {
      const next = await fetchPage(filters, { after: page.endCursor }, gql);
      setPage((current) => ({
        ...next,
        transactions: appendPage(current.transactions, next.transactions),
      }));
    } catch (e) {
      toastError(t('categorize.toasts.loadMoreFailed'), e, t, categorizeErrorMessage);
    } finally {
      setLoadingMore(false);
    }
  }

  if (rows.length === 0) return <>{empty}</>;

  return (
    <TwView className="gap-4">
      <ReviewToolbar
        allSelected={isAllSelected(rows, selected)}
        onToggleAll={() => setSelection(toggleAll(rows, selected))}
        shown={rows.length}
        total={page.totalCount}
        canSuggest={suggestionTargets(rows, selected).ids.length > 0}
        suggesting={busy === 'suggest'}
        busy={busy !== null}
        onSuggest={suggest}
        reviewCount={review.length}
        onReviewAll={(action) => reviewMany(action, review)}
      />
      {groups.map((group) => (
        <TwView key={group.day} className="gap-2">
          <LabelSm accessibilityRole="header" className="px-1">
            {group.heading}
          </LabelSm>
          {group.rows.map((row) => (
            <ReviewRow
              key={row.id}
              row={row}
              selected={selected.has(row.id)}
              busy={busy !== null}
              onSelectedChange={(checked) =>
                setSelection(toggleSelection(selected, row.id, checked))
              }
              onReview={(action) => reviewMany(action, [row.id])}
            />
          ))}
        </TwView>
      ))}
      {page.hasNextPage ? (
        <Button
          variant="outline"
          className="w-full"
          label={loadingMore ? t('common.loading') : t('common.loadMore')}
          disabled={loadingMore}
          onPress={loadMore}
        />
      ) : null}
      {selected.size > 0 ? (
        <MoveBar
          count={selected.size}
          categories={options}
          busy={busy === 'move'}
          onMove={move}
          onClear={() => setSelection(new Set())}
        />
      ) : null}
    </TwView>
  );
}
