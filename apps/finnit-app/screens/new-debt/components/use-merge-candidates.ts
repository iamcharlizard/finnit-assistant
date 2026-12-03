import * as React from 'react';

import { loadMergeCandidates, type MergeCandidate } from '@finnit/core/debts/api';
import type { LoanForm } from '@finnit/core/debts/loan-form';

import { useGql } from '@/lib/graphql/runner';

/**
 * Same lender as a loan already registered: offer to add it there. Returns
 * the loans found, the user's choice (a loan's id or `separate`) and the
 * loan to add it to, if any.
 */
export function useMergeCandidates(mergeable: boolean, loan: LoanForm) {
  const gql = useGql();
  const [candidates, setCandidates] = React.useState<MergeCandidate[]>([]);
  const [mergeChoice, setMergeChoice] = React.useState<string | null>(null);
  React.useEffect(() => {
    if (!mergeable) return;
    let cancelled = false;
    const timer = setTimeout(() => {
      loadMergeCandidates({ loanType: loan.loanType, lenderName: loan.lenderName, lenderContactId: loan.lenderContactId || null }, gql)
        .then((found) => {
          if (cancelled) return;
          setCandidates(found);
          setMergeChoice((choice) => (choice === 'separate' || found.some((c) => c.id === choice) ? choice : null));
        })
        .catch(() => !cancelled && setCandidates([]));
    }, 400);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [mergeable, loan.loanType, loan.lenderName, loan.lenderContactId, gql]);
  const mergeInto = mergeable && mergeChoice && mergeChoice !== 'separate' ? mergeChoice : undefined;
  return { candidates, mergeChoice, setMergeChoice, mergeInto };
}
