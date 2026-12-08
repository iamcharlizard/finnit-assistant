import type { LenderTarget } from '@finnit/core/debts/lender-payment';
import type { DayKey } from '@finnit/core/finance/dates';
import type { PaymentItem } from '@finnit/core/recurring/view';

import { LenderPaymentSheet } from '@/components/debts/lender-payment/lender-payment-sheet';
import { LenderReopenSheet } from '@/components/debts/lender-payment/lender-reopen-sheet';
import { LinkExpenseSheet } from '@/components/loan-links/link-expense-sheet';
import { PayChoiceSheet } from './pay-choice-sheet';

/** What "Pagar a Oscar" needs of a loan's payment (a `PaymentItem`, or Inicio's list row). */
export type LoanPaymentRef = Pick<PaymentItem, 'key' | 'name' | 'debtId' | 'open' | 'day' | 'occurrenceId' | 'accountId'>;

/** "Pagar a Oscar" from a payment: new money, or an expense already recorded (`movementId`). */
export interface LenderSheet {
  item: LoanPaymentRef;
  target: LenderTarget;
  movementId?: string;
}

/** The sheets of `usePaymentActions`: how it was paid, the expense to link, "Pagar a Oscar", "Reabrir pago". */
export function PaymentActionSheets({
  today,
  busyKey,
  choosing,
  linking,
  lender,
  reopening,
  onRegister,
  onLink,
  onMarkOnly,
  onLinkWithLender,
  onLinked,
  onLenderSaved,
  onReopened,
  onClose,
}: {
  today: DayKey;
  busyKey: string | null;
  choosing: PaymentItem | null;
  linking: PaymentItem | null;
  lender: LenderSheet | null;
  reopening: PaymentItem | null;
  onRegister: (item: PaymentItem) => void;
  onLink: (item: PaymentItem) => void;
  onMarkOnly: (item: PaymentItem) => void;
  onLinkWithLender: (item: PaymentItem, transactionId: string) => void;
  onLinked: (item: PaymentItem) => void;
  onLenderSaved: (item: LoanPaymentRef) => void;
  onReopened: (item: PaymentItem) => void;
  onClose: () => void;
}) {
  return (
    <>
      {choosing ? (
        <PayChoiceSheet
          item={choosing}
          busy={busyKey === choosing.key}
          onRegister={() => onRegister(choosing)}
          onLink={() => onLink(choosing)}
          onMarkOnly={() => onMarkOnly(choosing)}
          onClose={onClose}
        />
      ) : null}
      {linking?.occurrenceId ? (
        <LinkExpenseSheet
          source={linking.debtId ? 'loan' : 'recurring'}
          occurrenceId={linking.occurrenceId}
          dateLabel={linking.dateLabel}
          amountLabel={linking.amountLabel}
          today={today}
          onClose={onClose}
          onLinked={() => onLinked(linking)}
          onNeedsLender={(transactionId) => onLinkWithLender(linking, transactionId)}
        />
      ) : null}
      {lender ? (
        <LenderPaymentSheet
          target={lender.target}
          from={{
            debtId: lender.item.debtId!,
            dueDate: lender.item.day,
            occurrenceId: lender.item.occurrenceId,
            accountId: lender.item.accountId,
          }}
          movementId={lender.movementId}
          today={today}
          onClose={onClose}
          onSaved={() => onLenderSaved(lender.item)}
        />
      ) : null}
      {reopening?.occurrenceId ? (
        <LenderReopenSheet itemId={reopening.occurrenceId} onClose={onClose} onSaved={() => onReopened(reopening)} />
      ) : null}
    </>
  );
}
