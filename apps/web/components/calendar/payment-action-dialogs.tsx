'use client';

import { toast } from '@finnit/ui/components/ui/toaster';

import { LinkExpenseDialog } from '@/components/loan-links/link-expense-dialog';
import { PayChoiceDialog } from '@/components/recurring/pay-choice-dialog';
import { useLocalizer } from '@/lib/i18n/client';

import type { usePaymentActions } from './use-payment-actions';

/** "Marcar pagado"'s choice and "Ligar gasto"'s picker for a payment. */
export function PaymentActionDialogs({
  actions,
  today,
  onLinked,
}: {
  actions: ReturnType<typeof usePaymentActions>;
  today: string;
  onLinked: () => void;
}) {
  const { t } = useLocalizer();
  const { choosing, linking, busyKey } = actions;
  return (
    <>
      {choosing ? (
        <PayChoiceDialog
          item={choosing}
          busy={busyKey === choosing.key}
          onRegister={() => actions.registerExpense(choosing)}
          onLink={() => {
            actions.setLinking(choosing);
            actions.setChoosing(null);
          }}
          onMarkOnly={() => actions.markOnly(choosing)}
          onClose={() => actions.setChoosing(null)}
        />
      ) : null}
      {linking?.occurrenceId ? (
        <LinkExpenseDialog
          source={linking.debtId ? 'loan' : 'recurring'}
          occurrenceId={linking.occurrenceId}
          dateLabel={linking.dateLabel}
          amountLabel={linking.amountLabel}
          today={today}
          onClose={() => actions.setLinking(null)}
          onLinked={() => {
            toast.success(t('recurring.toasts.linked', { name: linking.name }));
            actions.setLinking(null);
            onLinked();
          }}
        />
      ) : null}
    </>
  );
}
