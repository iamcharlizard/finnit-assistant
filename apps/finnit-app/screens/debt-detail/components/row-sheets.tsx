import { useTranslations } from 'use-intl';

import type { ScheduleRow } from '@finnit/core/debts/detail-view';

import { InstallmentEditSheet } from '@/components/debts/installment-edit-sheet';
import { RescheduleSheet } from '@/components/debts/reschedule-sheet';
import { LinkExpenseSheet } from '@/components/loan-links/link-expense-sheet';
import { UnlinkLoanSheet } from '@/components/loan-links/unlink-loan-sheet';

import type { DebtDetailView } from '../use-debt-detail';

/** What a payment's "⋮" opened in a sheet. */
export type RowAction = { kind: 'reschedule' | 'edit' | 'link' | 'unlink'; row: ScheduleRow };

/** The sheet for one payment of the loan: move it, edit it, link or unlink its expense. */
export function RowSheets({
  action,
  debt,
  view,
  today,
  onClose,
  onChanged,
}: {
  action: RowAction | null;
  debt: DebtDetailView['debt'];
  view: DebtDetailView;
  today: string;
  onClose: () => void;
  onChanged: (message: string) => void;
}) {
  const t = useTranslations('debts.detail');
  const tl = useTranslations('debts.links');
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
      />
    );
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
