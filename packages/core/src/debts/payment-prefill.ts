import { roundCents } from '../finance/money';
import type { PendingPayment } from './allocation';
import type { ApiDebt } from './types';

/** What the chosen pending payments still owe, together. */
export function dueOfChosen(
  pending: readonly PendingPayment[] | undefined,
  ids: readonly string[],
): number {
  return roundCents(
    (pending ?? [])
      .filter((p) => ids.includes(p.occurrenceId))
      .reduce((sum, p) => sum + p.due, 0),
  );
}

/**
 * The pending payments a new payment covers at first: the one it was
 * opened from, else the oldest. None without pending payments.
 */
export function initialChosen(
  pending: readonly PendingPayment[] | undefined,
  installment?: { occurrenceId: string },
): string[] {
  if (!pending) return [];
  return installment
    ? [installment.occurrenceId]
    : pending.slice(0, 1).map((p) => p.occurrenceId);
}

/**
 * The debt as the payment form should see it: its suggested amount is what
 * the chosen pending payments owe, the scheduled payment it was opened
 * from, the loan's installment, or the debt's own minimum.
 */
export function paymentPrefillDebt<
  D extends Pick<ApiDebt, 'minPaymentAmount' | 'installmentAmount'>,
>(
  debt: D,
  {
    pending,
    chosen,
    installment,
  }: {
    pending?: readonly PendingPayment[];
    chosen: readonly string[];
    installment?: { amount: number };
  },
): D {
  if (pending && chosen.length > 0) {
    return { ...debt, minPaymentAmount: dueOfChosen(pending, chosen) };
  }
  if (installment) return { ...debt, minPaymentAmount: installment.amount };
  if (debt.installmentAmount != null) {
    return { ...debt, minPaymentAmount: debt.installmentAmount };
  }
  return debt;
}
