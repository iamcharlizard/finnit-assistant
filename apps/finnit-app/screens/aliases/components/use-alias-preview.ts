import * as React from 'react';

import { previewAlias, regexErrorOf } from '@finnit/core/aliases/api';
import { PREVIEW_DEBOUNCE_MS, previewInput, previewKey, type AliasForm } from '@finnit/core/aliases/form';
import type { AliasPreviewState } from '@finnit/core/aliases/types';

import { useGql } from '@/lib/graphql/runner';

/**
 * Live "Coincide con N movimientos" for the alias being edited (the web's
 * useAliasPreview): asks once the match type and pattern stop changing
 * for a moment, keeping only the latest answer. Offline, the device
 * answers from its copy.
 */
export function useAliasPreview(
  { matchType, pattern, priority }: Pick<AliasForm, 'matchType' | 'pattern' | 'priority'>,
  /** The rule being edited (its own movements aren't "another rule"). */
  aliasId: string | null,
): AliasPreviewState {
  const gql = useGql();
  const input = React.useMemo(() => previewInput({ matchType, pattern, priority }), [matchType, pattern, priority]);
  const key = previewKey(input);
  const [result, setResult] = React.useState<{ key: string; state: AliasPreviewState } | null>(null);

  React.useEffect(() => {
    if (!input || !key) return;
    let cancelled = false;
    const timer = setTimeout(() => {
      previewAlias(input, gql, aliasId)
        .then((preview) => !cancelled && setResult({ key, state: { status: 'ready', preview } }))
        .catch((error: unknown) => !cancelled && setResult({ key, state: { status: 'error', regexError: regexErrorOf(error) } }));
    }, PREVIEW_DEBOUNCE_MS);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [input, key, gql, aliasId]);

  if (!key) return { status: 'idle' };
  if (result?.key === key) return result.state;
  return { status: 'loading' };
}
