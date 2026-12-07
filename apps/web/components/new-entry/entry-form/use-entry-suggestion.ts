'use client';

import * as React from 'react';

import { useDebouncedValue } from '@/hooks/use-debounced-value';
import { gql } from '@/lib/graphql/client';
import {
  NO_ENTRY_SUGGESTION,
  SUGGEST_ENTRY_FIELDS_QUERY,
  suggestEntryVariables,
  withAiCategory,
  type EntrySuggestion,
  type SuggestEntryFieldsResult,
} from '@finnit/core/new-entry/entry-suggestion';
import type { EntryDraft } from '@finnit/core/new-entry/form';

/** The history's answer once typing stops… */
const HISTORY_DELAY_MS = 400;
/** …and the AI's, when the history had no category. */
const AI_DELAY_MS = 800;

type Answer = { key: string; value: EntrySuggestion | null };

function ask(key: string, useAi: boolean): Promise<EntrySuggestion | null> {
  const input = { ...(JSON.parse(key) as object), useAi };
  return gql<SuggestEntryFieldsResult>(SUGGEST_ENTRY_FIELDS_QUERY, { input })
    .then((data) => data.suggestEntryFields)
    .catch(() => null);
}

/**
 * What the form fills in from the typed name (`suggestEntryFields`): the
 * history's answer ~400 ms after typing stops, then the AI's category
 * (~800 ms) when the history had none. `undefined` while the answer for the
 * settled name is on its way (the form keeps what it has); no suggestion
 * for a name too short. Stale answers are dropped. A failure is never an
 * error: it suggests nothing.
 */
export function useEntrySuggestion(
  draft: Pick<EntryDraft, 'merchant' | 'amount' | 'type' | 'date'>,
): EntrySuggestion | undefined {
  const variables = suggestEntryVariables(draft);
  const key = variables ? JSON.stringify(variables.input) : null;
  const historyKey = useDebouncedValue(key, HISTORY_DELAY_MS);
  const aiKey = useDebouncedValue(key, AI_DELAY_MS);
  const [history, setHistory] = React.useState<Answer | null>(null);
  const [ai, setAi] = React.useState<Answer | null>(null);

  React.useEffect(() => {
    if (!historyKey) return;
    let cancelled = false;
    void ask(historyKey, false).then((value) => {
      if (!cancelled) setHistory({ key: historyKey, value });
    });
    return () => {
      cancelled = true;
    };
  }, [historyKey]);

  const needsAi =
    aiKey !== null &&
    history?.key === aiKey &&
    !history.value?.categoryId &&
    ai?.key !== aiKey;
  React.useEffect(() => {
    if (!needsAi || !aiKey) return;
    if (typeof navigator !== 'undefined' && !navigator.onLine) return;
    let cancelled = false;
    void ask(aiKey, true).then((value) => {
      if (!cancelled) setAi({ key: aiKey, value });
    });
    return () => {
      cancelled = true;
    };
  }, [needsAi, aiKey]);

  if (!key) return NO_ENTRY_SUGGESTION;
  if (!history || history.key !== historyKey) return undefined;
  const base = history.value ?? NO_ENTRY_SUGGESTION;
  return withAiCategory(base, ai?.key === history.key ? ai.value : null);
}
