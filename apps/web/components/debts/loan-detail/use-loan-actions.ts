'use client';

import * as React from 'react';
import { useTranslations } from 'next-intl';

import { toast } from '@finnit/ui/components/ui/toaster';

import type { ConfirmRequest } from '@/components/admin/confirm-dialog';
import type { CandidatesState } from '@/components/debts/loan-candidates';
import {
  confirmLoanPayment,
  debtErrorMessage,
  deleteDebtCharge,
  deleteHistoricalPayment,
  loadLoanCandidates,
} from '@finnit/core/debts/api';
import {
  buildCandidateRows,
  type CandidateRow,
} from '@finnit/core/debts/detail-view';
import type { LoanDetailData } from '@/lib/debts/load';
import { gql } from '@/lib/graphql/client';
import { useLocalizer } from '@/lib/i18n/client';

/**
 * What the loan's screen does right away: the bank movements that look
 * like its payments (loaded after paint, reloaded after every change to
 * its payments) and confirming one, and deleting an amount or a payment
 * made before registering it (after a confirmation). `busy` is the row
 * being worked on.
 */
export function useLoanActions(data: LoanDetailData, refresh: () => void) {
  const { view, today } = data;
  const debt = view.debt;
  const l = useLocalizer();
  const { t } = l;
  const td = useTranslations('debts.detail');
  const [confirm, setConfirm] = React.useState<ConfirmRequest | null>(null);
  const [busy, setBusy] = React.useState<string | null>(null);
  const [candidates, setCandidates] = React.useState<CandidatesState>({
    status: 'loading',
  });
  const hasSchedule = Boolean(debt.recurringExpenseId);

  // Candidates may take a moment (the AI settles ties), so they load after paint.
  const loadCandidates = React.useCallback(() => {
    if (!hasSchedule || view.paidOff) {
      setCandidates({ status: 'ready', rows: [] });
      return;
    }
    setCandidates({ status: 'loading' });
    loadLoanCandidates(debt.id, gql)
      .then((found) =>
        setCandidates({
          status: 'ready',
          rows: buildCandidateRows(found, today, l),
        }),
      )
      .catch(() => setCandidates({ status: 'error' }));
  }, [debt.id, hasSchedule, view.paidOff, today, l]);

  // Reloaded after every change to the loan's payments.
  const stamp = `${debt.totalPaid}:${debt.remainingBalance}`;
  React.useEffect(() => {
    loadCandidates();
  }, [loadCandidates, stamp]);

  async function confirmCandidate(row: CandidateRow) {
    setBusy(row.key);
    try {
      await confirmLoanPayment(row.candidate, gql);
      toast.success(td('candidateConfirmed'));
      refresh();
    } catch (error) {
      toast.error(debtErrorMessage(error, t));
    } finally {
      setBusy(null);
    }
  }

  function askDelete(
    id: string,
    kind: 'Charge' | 'Payment',
    run: (id: string) => Promise<unknown>,
  ) {
    setConfirm({
      title: td(`delete${kind}Title`),
      description: td(`delete${kind}Description`),
      confirmLabel: td('deleteConfirm'),
      destructive: true,
      onConfirm: async () => {
        setConfirm(null);
        setBusy(id);
        try {
          await run(id);
          toast.success(
            td(kind === 'Charge' ? 'chargeDeleted' : 'paymentDeleted'),
          );
          refresh();
        } catch (error) {
          toast.error(debtErrorMessage(error, t));
        } finally {
          setBusy(null);
        }
      },
    });
  }

  return {
    busy,
    confirm,
    closeConfirm: () => setConfirm(null),
    candidates,
    loadCandidates,
    confirmCandidate,
    askDeleteCharge: (id: string) =>
      askDelete(id, 'Charge', (charge) => deleteDebtCharge(charge, gql)),
    askDeletePayment: (id: string) =>
      askDelete(id, 'Payment', (payment) =>
        deleteHistoricalPayment(payment, gql),
      ),
  };
}
