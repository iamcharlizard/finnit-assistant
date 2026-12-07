import { useTranslations } from 'use-intl';

import type { ScheduleRow } from '@finnit/core/debts/detail-view';
import { lenderTargetOf } from '@finnit/core/debts/lender-payment';

import { InstallmentEditSheet } from '@/components/debts/installment-edit-sheet';
import { LenderPaymentSheet } from '@/components/debts/lender-payment/lender-payment-sheet';
import { LenderReopenSheet } from '@/components/debts/lender-payment/lender-reopen-sheet';
import { RescheduleSheet } from '@/components/debts/reschedule-sheet';
import { LinkExpenseSheet } from '@/components/loan-links/link-expense-sheet';
import { UnlinkLoanSheet } from '@/components/loan-links/unlink-loan-sheet';

import type { DebtDetailView } from '../use-debt-detail';
import { reopenItemOf } from './schedule-rows';

/**
 * What a payment's "⋮" opened in a sheet. `lenderLink`: a personal loan's
 * payment linked to an expense of another amount ("Pagar a …" with it).
 */
export type RowAction =
  | { kind: 'reschedule' | 'edit' | 'link' | 'unlink' | 'reopen'; row: ScheduleRow }
  | { kind: 'lenderLink'; row: ScheduleRow; transactionId: string };

/** The sheet for one payment of the loan: move it, edit it, link or unlink its expense, reopen it. */
export function RowSheets({
  action,
  debt,
  view,
  today,
  onAction,
  onClose,
  onChanged,
}: {
  action: RowAction | null;
  debt: DebtDetailView['debt'];
  view: DebtDetailView;
  today: string;
  /** Another sheet takes over (a link that needs "Pagar a …"). */
  onAction: (action: RowAction) => void;
  onClose: () => void;
  onChanged: (message: string) => void;
}) {
  const t = useTranslations('debts.detail');
  const tl = useTranslations('debts.links');
  const tp = useTranslations('debts.toasts');
  const tr = useTranslations('recurring.toasts');
  if (!action) return null;
  const { row } = action;
  const done = (message: string) => () => {
    onClose();
    onChanged(message);
  };

  if (action.kind === 'reschedule' && row.occurrenceId) {
    return <RescheduleSheet row={{ ...row, occurrenceId: row.occurrenceId }} onClose={onClose} onSaved={done(t('rescheduled'))} />;
  }
  if (action.kind === 'link' && row.linkOccurrenceId) {
    return (
      <LinkExpenseSheet
        occurrenceId={row.linkOccurrenceId}
        dateLabel={row.dateLabel}
        amountLabel={row.amountLabel}
        today={today}
        onClose={onClose}
        onLinked={done(tl('expense.done'))}
        onNeedsLender={
          debt.loanType === 'personal' ? (transactionId) => onAction({ kind: 'lenderLink', row, transactionId }) : undefined
        }
      />
    );
  }
  if (action.kind === 'lenderLink') {
    // The sheet reloads lists and the widget itself; `done` toasts and reloads this screen.
    return (
      <LenderPaymentSheet
        target={lenderTargetOf(debt)}
        from={{ debtId: debt.id, dueDate: row.dueDate, occurrenceId: row.linkOccurrenceId }}
        movementId={action.transactionId}
        today={today}
        onClose={onClose}
        onSaved={done(tp('paid', { name: view.name }))}
      />
    );
  }
  const reopenId = action.kind === 'reopen' ? reopenItemOf(row) : null;
  if (reopenId) {
    return <LenderReopenSheet itemId={reopenId} onClose={onClose} onSaved={done(tr('reopen', { name: view.name }))} />;
  }
  if (action.kind === 'unlink' && row.unlinkOccurrenceId) {
    return <UnlinkLoanSheet occurrenceId={row.unlinkOccurrenceId} onClose={onClose} onUnlinked={done(tl('unlink.done'))} />;
  }
  if (action.kind === 'edit' && row.editOccurrenceId) {
    return (
      <InstallmentEditSheet
        row={{ ...row, editOccurrenceId: row.editOccurrenceId }}
        total={debt.installmentsTotal ?? view.schedule.length}
        terms={view.cardTerms}
        onClose={onClose}
        onSaved={done(t('editInstallment.saved'))}
      />
    );
  }
  return null;
}
