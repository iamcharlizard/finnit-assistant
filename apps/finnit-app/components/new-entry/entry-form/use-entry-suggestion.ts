import * as React from 'react';

import {
  NO_ENTRY_SUGGESTION,
  SUGGEST_ENTRY_FIELDS_QUERY,
  suggestEntryVariables,
  withAiCategory,
  type EntrySuggestion,
  type SuggestEntryFieldsResult,
} from '@finnit/core/new-entry/entry-suggestion';
import type { EntryDraft } from '@finnit/core/new-entry/form';

import { useGql } from '@/lib/graphql/runner';
import { offlineSync } from '@/lib/offline/sync-service';

/** The history's answer once typing stops… */
const HISTORY_DELAY_MS = 400;
/** …and the AI's, when the history had no category. */
const AI_DELAY_MS = 800;

type Answer = { key: string; value: EntrySuggestion | null };

function useDebounced<T>(value: T, delayMs: number): T {
  const [debounced, setDebounced] = React.useState(value);
  React.useEffect(() => {
    const timer = setTimeout(() => setDebounced(value), delayMs);
    return () => clearTimeout(timer);
  }, [value, delayMs]);
  return debounced;
}

/**
 * What the form fills in from the typed name (`suggestEntryFields`, answered
 * on the device offline): the history's answer ~400 ms after typing stops,
 * then the AI's category (~800 ms, with a connection) when the history had
 * none. `undefined` while the answer for the settled name is on its way (the
 * form keeps what it has); no suggestion for a name too short. Stale answers
 * are dropped; a failure suggests nothing.
 */
export function useEntrySuggestion(
  draft: Pick<EntryDraft, 'merchant' | 'amount' | 'type' | 'date'>,
): EntrySuggestion | undefined {
  const gql = useGql();
  const variables = suggestEntryVariables(draft);
  const key = variables ? JSON.stringify(variables.input) : null;
  const historyKey = useDebounced(key, HISTORY_DELAY_MS);
  const aiKey = useDebounced(key, AI_DELAY_MS);
  const [history, setHistory] = React.useState<Answer | null>(null);
  const [ai, setAi] = React.useState<Answer | null>(null);

  const ask = React.useCallback(
    (asked: string, useAi: boolean) =>
      gql<SuggestEntryFieldsResult>(SUGGEST_ENTRY_FIELDS_QUERY, {
        input: { ...(JSON.parse(asked) as object), useAi },
      })
        .then((data) => data.suggestEntryFields)
        .catch(() => null),
    [gql],
  );

  React.useEffect(() => {
    if (!historyKey) return;
    let cancelled = false;
    void ask(historyKey, false).then((value) => {
      if (!cancelled) setHistory({ key: historyKey, value });
    });
    return () => {
      cancelled = true;
    };
  }, [historyKey, ask]);

  const needsAi = aiKey !== null && history?.key === aiKey && !history.value?.categoryId && ai?.key !== aiKey;
  React.useEffect(() => {
    if (!needsAi || !aiKey || !offlineSync.getStatus().online) return;
    let cancelled = false;
    void ask(aiKey, true).then((value) => {
      if (!cancelled) setAi({ key: aiKey, value });
    });
    return () => {
      cancelled = true;
    };
  }, [needsAi, aiKey, ask]);

  if (!key) return NO_ENTRY_SUGGESTION;
  if (!history || history.key !== historyKey) return undefined;
  return withAiCategory(history.value ?? NO_ENTRY_SUGGESTION, ai?.key === history.key ? ai.value : null);
}
