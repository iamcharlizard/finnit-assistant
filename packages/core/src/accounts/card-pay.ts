import { dayKeyOf } from '../finance/dates';
import type { ApiCardPeriod, CardPaymentDraft } from './card-period';

const draftOf = (period: ApiCardPeriod, amount: number): CardPaymentDraft => ({
  accountId: period.accountId,
  amount: amount > 0 ? amount.toFixed(2) : '',
  dueDate: dayKeyOf(period.paymentDueDate),
});

/**
 * What the card's "Pagar tarjeta" (at the top of its page) pays: the closed
 * cycle still to pay with the nearest due date, else the latest overdue
 * one, else the running cycle (what it has so far). Null without cycles
 * (no cut-off and payment days): a payment without a cycle.
 */
export function cardPayTarget(
  periods: ReadonlyArray<ApiCardPeriod>,
): CardPaymentDraft | null {
  const owing = periods.filter(
    (p) => p.status !== 'open' && p.status !== 'paid' && p.remaining > 0,
  );
  const byDue = (a: ApiCardPeriod, b: ApiCardPeriod) =>
    dayKeyOf(a.paymentDueDate).localeCompare(dayKeyOf(b.paymentDueDate));
  const due = owing.filter((p) => p.status === 'due').sort(byDue)[0];
  const overdue = owing
    .filter((p) => p.status === 'unpaid')
    .sort((a, b) => byDue(b, a))[0];
  const pick = due ?? overdue;
  if (pick) return draftOf(pick, pick.remaining);
  const open = periods.find((p) => p.status === 'open');
  return open ? draftOf(open, open.balanceAtStatement) : null;
}
