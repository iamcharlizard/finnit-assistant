'use client';

import { toast } from '@finnit/ui/components/ui/toaster';

import { LenderPaymentDialog } from '@/components/debts/lender-payment-dialog/lender-payment-dialog';
import { LinkExpenseDialog } from '@/components/loan-links/link-expense-dialog';
import { PayChoiceDialog } from '@/components/recurring/pay-choice-dialog';
import type { BudgetCategory } from '@finnit/core/budgets/types';
import type { DayKey } from '@finnit/core/finance/dates';
import type { ApiAccount } from '@finnit/core/finance/types';
import { useLocalizer } from '@/lib/i18n/client';

import type { usePaymentActions } from './use-payment-actions';

/**
 * "Marcar pagado"'s choice, "Ligar gasto"'s picker and, for a personal
 * loan's payment, "Pagar a Oscar" with that payment ticked.
 */
export function PaymentActionDialogs({
  actions,
  today,
  accounts,
  categories,
  onLinked,
}: {
  actions: ReturnType<typeof usePaymentActions>;
  today: DayKey;
  accounts: ApiAccount[];
  categories: BudgetCategory[];
  onLinked: () => void;
}) {
  const { t } = useLocalizer();
  const { choosing, linking, lenderPaying, busyKey } = actions;
  return (
    <>
      {choosing ? (
        <PayChoiceDialog
          item={choosing}
          busy={busyKey === choosing.key}
          onRegister={() => void actions.registerExpense(choosing)}
          onLink={() => {
            actions.setLinking(choosing);
            actions.setChoosing(null);
          }}
          onMarkOnly={() => actions.markOnly(choosing)}
          onClose={() => actions.setChoosing(null)}
        />
      ) : null}
      {lenderPaying ? (
        <LenderPaymentDialog
          target={lenderPaying.target}
          lenderName={lenderPaying.lenderName}
          preselect={lenderPaying.preselect}
          accounts={accounts}
          categories={categories}
          today={today}
          onClose={() => actions.setLenderPaying(null)}
          onSaved={() => {
            toast.success(
              t('recurring.toasts.payRegistered', {
                name: lenderPaying.name,
              }),
            );
            actions.setLenderPaying(null);
            onLinked();
          }}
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
          onNeedsLender={(transactionId) => {
            actions.setLinking(null);
            actions.splitLinked(linking, transactionId);
          }}
        />
      ) : null}
    </>
  );
}
