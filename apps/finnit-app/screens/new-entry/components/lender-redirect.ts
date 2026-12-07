import { loadDebtLender } from '@finnit/core/debts/api';
import { lenderPaymentErrorKey } from '@finnit/core/debts/lender-payment';
import type { GqlRunner } from '@finnit/core/graphql/request';
import type { PayableOption } from '@finnit/core/recurring/pay';

import { openLenderPaymentAfterClose } from '@/components/debts/lender-payment/lender-payment-host';

/**
 * Linking an expense already recorded to a personal loan's payment that
 * owes another amount (`LENDER_PAYMENT_SPLIT` needsReceiver): instead of
 * an error, "Pagar a …" opens with that expense as the payment, once the
 * form (`close`) has gone. False when `error` is anything else.
 */
export async function lenderInsteadOfLink(
  error: unknown,
  option: PayableOption,
  transactionId: string,
  { gql, close }: { gql: GqlRunner; close: () => void },
): Promise<boolean> {
  if (!option.debtId || lenderPaymentErrorKey(error) !== 'debts.lenderPayment.errors.needsReceiver') return false;
  const lender = await loadDebtLender(option.debtId, gql).catch(() => null);
  if (!lender) return false;
  close();
  openLenderPaymentAfterClose({
    target: lender.target,
    name: option.name,
    movementId: transactionId,
    from: { debtId: option.debtId, dueDate: option.day, occurrenceId: option.occurrenceId },
  });
  return true;
}
