'use client';

import * as React from 'react';

import type { ApiTransaction } from '@finnit/core/finance/types';
import type { EntryAccount } from '@finnit/core/new-entry/graphql';
import {
  CONVERT_DATA_QUERY,
  candidatesIn,
  convertTargets,
  initialConvertChoice,
  proposedCandidate,
  type ConvertData,
  type ConvertMode,
  type ConvertSource,
} from '@finnit/core/transfers/convert';
import { gql, requestErrorMessage } from '@/lib/graphql/client';
import { useLocalizer } from '@/lib/i18n/client';

/** Converting from a suggestion: it is resolved, and can be remembered. */
export interface FromSuggestion {
  id: string;
  pattern: string;
  accountId: string | null;
  counterpartTransactionId: string | null;
}

export interface ConvertTargetsData {
  targets: EntryAccount[];
  candidates: ApiTransaction[];
}

/**
 * The accounts a movement can be converted against and the movements that
 * may be its other side, with the account (and movement) proposed first.
 */
export function useConvertData(
  source: ConvertSource,
  mode: ConvertMode,
  suggestion: FromSuggestion | undefined,
) {
  const { t } = useLocalizer();
  const [data, setData] = React.useState<ConvertTargetsData | null>(null);
  const [loadError, setLoadError] = React.useState<string | null>(null);
  const [accountId, setAccountId] = React.useState<string | null>(null);
  const [candidateId, setCandidateId] = React.useState<string | null>(null);

  React.useEffect(() => {
    let alive = true;
    gql<ConvertData>(CONVERT_DATA_QUERY, { id: source.id })
      .then((result) => {
        if (!alive) return;
        const targets = convertTargets(
          result.accounts.edges.map((edge) => edge.node),
          source,
          mode,
        );
        setData({ targets, candidates: result.transferCandidates });
        const start = initialConvertChoice(
          result.transferCandidates,
          targets,
          source,
        );
        // The suggestion's account (and movement) wins when still valid.
        const suggested =
          suggestion?.accountId &&
          targets.some((a) => a.id === suggestion.accountId)
            ? suggestion.accountId
            : null;
        if (suggested) {
          const inSuggested = candidatesIn(
            result.transferCandidates,
            suggested,
          );
          setAccountId(suggested);
          setCandidateId(
            inSuggested.find(
              (c) => c.id === suggestion?.counterpartTransactionId,
            )?.id ??
              proposedCandidate(result.transferCandidates, suggested, source),
          );
        } else {
          setAccountId(start.accountId);
          setCandidateId(start.candidateId);
        }
      })
      .catch((e: unknown) => {
        if (alive) setLoadError(requestErrorMessage(e, t));
      });
    return () => {
      alive = false;
    };
  }, [source, suggestion, mode, t]);

  return {
    data,
    loadError,
    accountId,
    setAccountId,
    candidateId,
    setCandidateId,
  };
}
