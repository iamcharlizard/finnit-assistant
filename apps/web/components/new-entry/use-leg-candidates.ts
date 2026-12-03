'use client';

import * as React from 'react';

import type { TransferDraft } from '@finnit/core/new-entry/form';
import {
  TRANSFER_LEG_CANDIDATES_QUERY,
  legCandidatesArgs,
  type TransferLegCandidates,
} from '@finnit/core/transfers/legs';
import { gql } from '@/lib/graphql/client';

/**
 * Looks for a transfer's sides already recorded (e.g. the bank brought the
 * deposit) a moment after the accounts, amount or date change.
 */
export function useLegCandidates(
  draft: TransferDraft,
  onLegs: (legs: TransferLegCandidates | null) => void,
) {
  const args = legCandidatesArgs({
    fromAccountId: draft.fromAccountId ?? null,
    toAccountId: draft.toAccountId ?? null,
    amount: draft.amount,
    date: draft.date ?? null,
  });
  const argsKey = args ? JSON.stringify(args) : null;
  React.useEffect(() => {
    if (!argsKey) {
      onLegs(null);
      return;
    }
    let live = true;
    const timer = window.setTimeout(() => {
      gql<{ transferLegCandidates: TransferLegCandidates }>(
        TRANSFER_LEG_CANDIDATES_QUERY,
        JSON.parse(argsKey) as Record<string, unknown>,
      )
        .then((data) => live && onLegs(data.transferLegCandidates))
        .catch(() => live && onLegs(null));
    }, 400);
    return () => {
      live = false;
      window.clearTimeout(timer);
    };
  }, [argsKey, onLegs]);
}
