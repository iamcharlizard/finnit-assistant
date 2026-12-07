'use client';

import { useTranslations } from 'next-intl';

import { LoanCandidates } from '@/components/debts/loan-candidates';
import { LoanPaymentsTable } from '@/components/debts/loan-payments-table';
import type { LoanDetailView } from '@finnit/core/debts/detail-view';
import type { useLoanActions } from '../use-loan-actions';

/**
 * "Registrados": the bank movements that look like the loan's payments and
 * the payments already made (a personal loan's scheduled ones are in
 * "Programados").
 */
export function PaymentsTab({
  view,
  actions,
}: {
  view: LoanDetailView;
  actions: ReturnType<typeof useLoanActions>;
}) {
  const td = useTranslations('debts.detail');
  const hasSchedule = Boolean(view.debt.recurringExpenseId);

  return (
    <>
      {hasSchedule && !view.paidOff ? (
        <LoanCandidates
          state={actions.candidates}
          busy={actions.busy}
          onRetry={actions.loadCandidates}
          onConfirm={actions.confirmCandidate}
        />
      ) : null}

      <section aria-labelledby="loan-payments" className="flex flex-col gap-3">
        <h2
          id="loan-payments"
          className="px-1 text-lg font-bold text-on-background"
        >
          {td('paymentsTitle')}
        </h2>
        {view.payments.length === 0 ? (
          <p className="px-1 text-sm text-on-surface-variant">
            {td('paymentsEmpty')}
          </p>
        ) : (
          <LoanPaymentsTable
            rows={view.payments}
            busy={actions.busy}
            onDelete={actions.askDeletePayment}
          />
        )}
        <p className="px-1 text-xs text-on-surface-variant">
          {td('paymentsHint')}
        </p>
      </section>
    </>
  );
}
