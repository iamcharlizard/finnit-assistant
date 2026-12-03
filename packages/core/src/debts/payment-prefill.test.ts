import { strict as assert } from 'node:assert';
import { describe, it } from 'node:test';

import type { PendingPayment } from './allocation';
import {
  dueOfChosen,
  initialChosen,
  paymentPrefillDebt,
} from './payment-prefill';

const pending = (id: string, due: number): PendingPayment => ({
  occurrenceId: id,
  dueDate: `2026-12-${id}`,
  dateLabel: id,
  due,
  dueLabel: String(due),
  concepts: [],
});
const rows = [pending('01', 100.1), pending('15', 200.2)];
const debt = { minPaymentAmount: 50, installmentAmount: 75 };

describe('payment prefill', () => {
  it('adds up what the chosen payments owe', () => {
    assert.equal(dueOfChosen(rows, ['01', '15']), 300.3);
    assert.equal(dueOfChosen(undefined, ['01']), 0);
  });

  it('starts on the payment it was opened from, else the oldest', () => {
    assert.deepEqual(initialChosen(rows, { occurrenceId: '15' }), ['15']);
    assert.deepEqual(initialChosen(rows), ['01']);
    assert.deepEqual(initialChosen(undefined, { occurrenceId: '15' }), []);
  });

  it('suggests the chosen, the opened, the installment or the minimum', () => {
    const opts = { chosen: ['15'] };
    assert.equal(
      paymentPrefillDebt(debt, { ...opts, pending: rows }).minPaymentAmount,
      200.2,
    );
    assert.equal(
      paymentPrefillDebt(debt, { chosen: [], installment: { amount: 9 } })
        .minPaymentAmount,
      9,
    );
    assert.equal(paymentPrefillDebt(debt, { chosen: [] }).minPaymentAmount, 75);
    const plain = { minPaymentAmount: 50, installmentAmount: null };
    assert.equal(paymentPrefillDebt(plain, { chosen: [] }), plain);
  });
});
