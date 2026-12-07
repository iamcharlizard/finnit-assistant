'use client';

import { useTranslations } from 'next-intl';

import { InfoHint } from '@finnit/ui/components/ui/info-hint';

import { LoanCandidates } from '@/components/debts/loan-candidates';
import { LoanPaymentsTable } from '@/components/debts/loan-payments-table';
import type { LoanDetailView } from '@finnit/core/debts/detail-view';
import { LoanAmortizationTable } from '../components/loan-amortization-table';
import type { useLoanActions } from '../use-loan-actions';
import type { LoanDialogs } from '../use-loan-dialogs';

/**
 * "Pagos": a personal loan's scheduled payments, the bank movements that
 * look like its payments, and the payments already made.
 */
export function PaymentsTab({
  view,
  personal,
  actions,
  dialogs,
  onOpenMovement,
}: {
  view: LoanDetailView;
  personal: boolean;
  actions: ReturnType<typeof useLoanActions>;
  dialogs: LoanDialogs;
  onOpenMovement: (transactionId: string) => void;
}) {
  const td = useTranslations('debts.detail');
  const hasSchedule = Boolean(view.debt.recurringExpenseId);

  return (
    <>
      {personal && view.schedule.length > 0 ? (
        <section
          aria-labelledby="loan-scheduled"
          className="flex flex-col gap-3"
        >
          <h2
            id="loan-scheduled"
            className="flex items-center gap-1 px-1 text-lg font-bold text-on-background"
          >
            {td('scheduledTitle')}
            <InfoHint label={td('scheduledTitle')}>
              {td('scheduledHint')}
            </InfoHint>
          </h2>
          <LoanAmortizationTable
            rows={view.schedule}
            hasBreakdown={false}
            hasFees={false}
            onPay={(row) => dialogs.setPaying({ row })}
            onReschedule={dialogs.setMoving}
            onLinkExpense={dialogs.setLinkingRow}
            onUnlink={dialogs.setUnlinkingRow}
            onOpenMovement={onOpenMovement}
            onParts={(row) =>
              dialogs.setPanel({ kind: 'parts', rowKey: row.key })
            }
            onReopen={dialogs.reopen}
          />
        </section>
      ) : null}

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
