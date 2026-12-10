import { useTranslations } from 'use-intl';

import { pendingPayments } from '@finnit/core/debts/allocation';
import { lenderTargetOf } from '@finnit/core/debts/lender-payment';
import type { ScheduleRow } from '@finnit/core/debts/detail-view';
import type { ApiDebtCharge } from '@finnit/core/debts/types';
import { toast } from '@finnit/ui-native/components/ui/toaster';

import { ChargeSheet } from '@/components/debts/charge-sheet';
import { LoanEditSheet } from '@/components/debts/loan-edit-sheet';
import { LenderPaymentSheet } from '@/components/debts/lender-payment/lender-payment-sheet';
import { PaymentSheet } from '@/components/debts/payment-sheet';
import { toastSaved } from '@/lib/feedback/toasts';
import { useLocalizer } from '@/lib/i18n/i18n-provider';

import type { ChargeScheduleView, DebtDetailView } from '../use-debt-detail';

/** What the debt's own sheets are showing: a payment, a purchase, or its terms. */
export type DebtSheet =
  | { kind: 'pay'; row?: ScheduleRow }
  | { kind: 'charge'; charge?: ApiDebtCharge }
  | { kind: 'edit' };

/** Pay the debt (or one payment), add or edit a purchase, edit the loan. */
export function DebtSheets({
  sheet,
  view,
  container,
  chargeViews,
  today,
  onClose,
  onChanged,
  onChargeAdded,
}: {
  sheet: DebtSheet | null;
  view: DebtDetailView;
  container: boolean;
  chargeViews: Map<string, ChargeScheduleView>;
  today: string;
  onClose: () => void;
  onChanged: (message: string) => void;
  /** A new purchase was saved: its payments open once it shows up. */
  onChargeAdded: () => void;
}) {
  const t = useTranslations('debts.detail');
  const l = useLocalizer();
  const { debt } = view;
  if (!sheet) return null;

  if (sheet.kind === 'pay' && debt.loanType === 'personal') {
    // Paid to the lender: everything owed to them, this payment's items ticked.
    const { row } = sheet;
    return (
      <LenderPaymentSheet
        target={lenderTargetOf(debt)}
        from={row ? { debtId: debt.id, dueDate: row.dueDate, occurrenceId: row.occurrenceId } : undefined}
        today={today}
        onClose={onClose}
        onSaved={() => {
          onClose();
          // The sheet already reloaded lists and the widget.
          toastSaved(l.t('debts.toasts.paid', { name: view.name }), l.t);
        }}
      />
    );
  }

  if (sheet.kind === 'pay') {
    const { row } = sheet;
    return (
      <PaymentSheet
        debt={debt}
        remainingLabel={view.remaining}
        installment={
          row?.occurrenceId ? { occurrenceId: row.occurrenceId, amount: row.dueAmount, dateLabel: row.dateLabel, amountLabel: row.amountLabel } : undefined
        }
        pending={container ? pendingPayments(view.schedule) : undefined}
        accounts={view.accounts}
        categories={view.categories}
        today={today}
        onClose={onClose}
        onSaved={() => {
          onClose();
          onChanged(l.t('debts.toasts.paid', { name: view.name }));
        }}
      />
    );
  }

  if (sheet.kind === 'charge') {
    const { charge } = sheet;
    return (
      <ChargeSheet
        debt={debt}
        charge={charge}
        accounts={view.accounts}
        categories={view.categories}
        today={today}
        editedPayments={charge ? Boolean(chargeViews.get(charge.id)?.hasEdits) : false}
        onClose={onClose}
        onSaved={() => {
          if (!charge) onChargeAdded();
          onClose();
          onChanged(t(charge ? 'chargeUpdated' : 'chargeAdded'));
        }}
      />
    );
  }

  return (
    <LoanEditSheet
      debt={debt}
      categories={view.categories}
      today={today}
      onClose={onClose}
      onSaved={(didChange) => {
        onClose();
        if (didChange) onChanged(t('detailsSaved'));
        else toast.info(l.t('debts.toasts.noChanges'));
      }}
    />
  );
}
