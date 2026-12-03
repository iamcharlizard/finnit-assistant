'use client';

import * as React from 'react';

import {
  loadMergeCandidates,
  type MergeCandidate,
} from '@finnit/core/debts/api';
import type { LoanForm } from '@finnit/core/debts/loan-form';
import { gql } from '@/lib/graphql/client';

export interface MergeState {
  /** The loan may join one already registered with the same lender. */
  mergeable: boolean;
  candidates: MergeCandidate[];
  /** The loan it joins, 'separate', or null while undecided. */
  choice: string | null;
  setChoice: (choice: string) => void;
  /** The loan it joins, if any. */
  mergeInto: string | undefined;
}

/**
 * Same lender as a loan already registered (purchase financing or a
 * personal loan): offers to add it there. Looked up 400 ms after the
 * lender stops changing.
 */
export function useMergeCandidates(
  form: Pick<LoanForm, 'loanType' | 'lenderName' | 'lenderContactId'>,
  enabled: boolean,
): MergeState {
  const [candidates, setCandidates] = React.useState<MergeCandidate[]>([]);
  const [choice, setChoice] = React.useState<string | null>(null);
  const mergeable =
    enabled &&
    (form.loanType === 'purchase_financing' || form.loanType === 'personal');
  const { loanType, lenderName, lenderContactId } = form;

  React.useEffect(() => {
    if (!mergeable) {
      setCandidates([]);
      return;
    }
    let cancelled = false;
    const timer = setTimeout(() => {
      loadMergeCandidates(
        { loanType, lenderName, lenderContactId: lenderContactId || null },
        gql,
      )
        .then((found) => {
          if (cancelled) return;
          setCandidates(found);
          setChoice((current) =>
            current === 'separate' || found.some((c) => c.id === current)
              ? current
              : null,
          );
        })
        .catch(() => !cancelled && setCandidates([]));
    }, 400);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [mergeable, loanType, lenderName, lenderContactId]);

  return {
    mergeable,
    candidates,
    choice,
    setChoice,
    mergeInto: choice && choice !== 'separate' ? choice : undefined,
  };
}
