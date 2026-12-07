import { accountLabel } from '@finnit/core/finance/accounts';
import {
  lenderPaymentErrorKey,
  type LenderPaymentMovement,
} from '@finnit/core/debts/lender-payment';
import { gql } from '@/lib/graphql/client';

const LENDER_MOVEMENT_QUERY = `query LenderMovement($id: String!) {
  transaction(id: $id) { id amount currency accountId txnDate account { id name metadata { nickname } } }
}`;

/**
 * The expense "Ligar gasto" uses as a personal loan's payment, with its
 * account's name (the dialog shows it read-only).
 */
export async function loadLenderMovement(
  transactionId: string,
): Promise<LenderPaymentMovement & { accountName: string }> {
  const { transaction } = await gql<{
    transaction: {
      id: string;
      amount: number;
      currency: string | null;
      accountId: string;
      txnDate: string;
      account: { name: string; metadata: { nickname?: string | null } | null };
    };
  }>(LENDER_MOVEMENT_QUERY, { id: transactionId });
  return {
    id: transaction.id,
    amount: transaction.amount,
    currency: transaction.currency,
    accountId: transaction.accountId,
    txnDate: transaction.txnDate,
    accountName: accountLabel(transaction.account),
  };
}

/** "Ligar gasto" on a personal loan's payment with another amount: split it in "Pagar a …". */
export function needsLenderSplit(error: unknown): boolean {
  return (
    lenderPaymentErrorKey(error) === 'debts.lenderPayment.errors.needsReceiver'
  );
}

/** Reopening a personal loan's payment moves its money ("Reabrir pago"). */
export function needsLenderReopen(error: unknown): boolean {
  return (
    lenderPaymentErrorKey(error) === 'debts.lenderPayment.errors.reopenRequired'
  );
}
