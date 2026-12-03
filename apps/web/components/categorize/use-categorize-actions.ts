'use client';

import * as React from 'react';

import { toast } from '@finnit/ui/components/ui/toaster';

import type { useCategorizePages } from '@/hooks/use-categorize-pages';
import {
  categorize,
  categorizeErrorMessage,
  reviewSuggestions,
  suggestCategories,
} from '@finnit/core/categorize/api';
import {
  SUGGEST_MAX,
  selectedIds,
  suggestionOutcome,
  suggestionTargets,
} from '@finnit/core/categorize/selection';
import type { toCategorizeRow } from '@finnit/core/categorize/view';
import { gql } from '@/lib/graphql/client';
import { useLocalizer } from '@/lib/i18n/client';

export type CategorizeBusy =
  | 'move'
  | 'suggest'
  | 'accept'
  | 'reject'
  | `row:${string}`
  | null;

type Row = ReturnType<typeof toCategorizeRow>;

/**
 * "Por clasificar"'s actions, one at a time: move the selection to a
 * category, ask the AI for suggestions, accept or reject them.
 */
export function useCategorizeActions({
  pages,
  rows,
  selected,
  clearSelection,
  onChange,
}: {
  pages: ReturnType<typeof useCategorizePages>;
  rows: Row[];
  selected: ReadonlySet<string>;
  clearSelection: () => void;
  onChange?: () => void;
}) {
  const { t } = useLocalizer();
  const [busy, setBusy] = React.useState<CategorizeBusy>(null);
  const [notice, setNotice] = React.useState<string | null>(null);

  const fail = (e: unknown) => toast.error(categorizeErrorMessage(e, t));

  async function run(
    kind: Exclude<CategorizeBusy, null>,
    action: () => Promise<void>,
  ) {
    if (busy) return;
    setBusy(kind);
    try {
      await action();
    } catch (e) {
      fail(e);
    } finally {
      setBusy(null);
    }
  }

  const move = (categoryId: string, remember: boolean) =>
    run('move', async () => {
      const ids = selectedIds(rows, selected);
      const changed = await categorize(ids, categoryId, remember, gql);
      toast.success(t('categorize.toasts.categorized', { count: changed }));
      clearSelection();
      await pages.reload();
      onChange?.();
    });

  const suggest = () =>
    run('suggest', async () => {
      const { ids, truncated } = suggestionTargets(rows, selected);
      setNotice(
        truncated ? t('categorize.tooMany', { max: SUGGEST_MAX }) : null,
      );
      const returned = await suggestCategories(ids, gql);
      pages.merge(returned);
      const outcome = suggestionOutcome(ids, returned);
      if (outcome.unavailable) setNotice(t('categorize.aiUnavailable'));
      else {
        toast.success(
          t('categorize.toasts.suggested', { count: outcome.suggested }),
        );
      }
    });

  const reviewMany = (
    action: 'accept' | 'reject',
    ids: string[],
    kind: Exclude<CategorizeBusy, null>,
  ) =>
    run(kind, async () => {
      const count = await reviewSuggestions(action, ids, gql);
      toast.success(
        t(
          action === 'accept'
            ? 'categorize.toasts.accepted'
            : 'categorize.toasts.rejected',
          { count },
        ),
      );
      await pages.reload();
      onChange?.();
    });

  return {
    busy,
    notice,
    dismissNotice: () => setNotice(null),
    move,
    suggest,
    reviewMany,
  };
}
