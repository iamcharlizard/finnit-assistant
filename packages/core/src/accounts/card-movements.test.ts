import { strict as assert } from 'node:assert';
import { describe, it } from 'node:test';

import {
  periodMovementsVariables,
  periodTabs,
  periodWindow,
  splitPeriodMovements,
} from './card-movements';

// Explora: cuts on the 16th, due on the 9th.
const TERMS = { statementDay: 16, paymentDueDay: 9 };

const closed = periodWindow(
  {
    periodStart: '2026-10-17',
    statementDate: '2026-11-16',
    paymentDueDate: '2026-12-09',
    status: 'due',
  },
  TERMS,
);
const running = periodWindow(
  {
    periodStart: '2026-11-17',
    statementDate: '2026-12-16',
    paymentDueDate: '2027-01-09',
    status: 'open',
  },
  TERMS,
);

const move = (id: string, day: string, effect: number, extra: Record<string, unknown> = {}) => ({
  id,
  txnDate: `${day}T00:00:00.000Z`,
  type: effect > 0 ? 'transfer' : 'expense',
  amount: Math.abs(effect),
  balanceEffect: effect,
  isPending: false,
  cancelledAt: null,
  bankDifference: false,
  ...extra,
});

const ids = (rows: { id: string }[]) => rows.map((r) => r.id);

describe('a card cycle lists each payment in the cycle it pays', () => {
  const rows = [
    move('charge-oct', '2026-10-20', -500),
    move('paid-oct-16', '2026-11-16', 2000), // on the cut-off: an advance of the cycle it closes
    move('pay-nov-28', '2026-11-28', 2000),
    move('pay-dec-1', '2026-12-01', 10000),
    move('charge-dec-1', '2026-12-01', -111),
    move('pay-dec-12', '2026-12-12', 300), // after the due date: the running cycle's
    move('pending-pay', '2026-11-30', 50, { isPending: true }),
    move('bank-diff', '2026-11-30', 80, { type: 'adjustment', bankDifference: true }),
  ];

  it('knows the cycle before\'s due date from the terms', () => {
    assert.equal(closed.previousDue, '2026-11-09');
    assert.equal(running.previousDue, '2026-12-09');
  });

  it('a closed cycle: its charges and, as "Pagos a este periodo", what paid it', () => {
    const { listed, payments } = splitPeriodMovements(rows, closed);
    assert.deepEqual(ids(listed), ['charge-oct', 'paid-oct-16']);
    assert.deepEqual(ids(payments), ['pay-nov-28', 'pay-dec-1']);
  });

  it('the running cycle: no payment of the cycle before, but its own charges and later credits', () => {
    const { listed, payments } = splitPeriodMovements(rows, running);
    assert.deepEqual(ids(listed), ['charge-dec-1', 'pay-dec-12', 'pending-pay', 'bank-diff']);
    assert.deepEqual(payments, []);
  });

  it('a purchase moved to installments: the bank\'s credit pays no cycle', () => {
    const reversal = move('msi-reversal', '2026-11-28', 5098, {
      type: 'adjustment',
      installmentsReversalOf: { debtId: 'plan-1' },
    });
    const { listed, payments } = splitPeriodMovements([...rows, reversal], closed);
    assert.deepEqual(ids(payments), ['pay-nov-28', 'pay-dec-1']);
    assert.ok(!ids(listed).includes('msi-reversal'));
    // Not linked: it would pay the closed cycle like any credit.
    const plain = { ...reversal, installmentsReversalOf: null };
    assert.ok(ids(splitPeriodMovements([...rows, plain], closed).payments).includes('msi-reversal'));
  });

  it('loads a closed cycle up to its due date, a running one up to its cut-off', () => {
    assert.equal(periodMovementsVariables('c', closed).to.slice(0, 10), '2026-12-09');
    assert.equal(periodMovementsVariables('c', running).to.slice(0, 10), '2026-12-16');
    assert.equal(periodMovementsVariables('c', closed).from.slice(0, 10), '2026-10-17');
  });

  it('without terms it can\'t tell the cycle before\'s payments: they stay by date', () => {
    const bare = periodWindow(
      { periodStart: '2026-11-17', statementDate: '2026-12-16', paymentDueDate: '2027-01-09', status: 'open' },
      null,
    );
    assert.equal(bare.previousDue, null);
    assert.ok(ids(splitPeriodMovements(rows, bare).listed).includes('pay-dec-1'));
  });
});

describe('a cycle\'s tabs: "Gastos" and "Pagos al periodo"', () => {
  const rows = [
    move('charge-oct', '2026-10-20', -500),
    // Credits up to the cycle before's due date (Nov 9), refunds too, go to that cycle.
    move('refund-nov', '2026-11-14', 120, { type: 'income' }),
    move('bank-diff-oct', '2026-10-25', 80, {
      type: 'adjustment',
      bankDifference: true,
    }),
    move('advance-nov', '2026-11-12', 1000), // after the cycle before's due date
    move('pay-prev', '2026-11-05', 700), // pays the cycle before: in its tab
    move('pay-nov-28', '2026-11-28', 2000),
    move('charge-dec-1', '2026-12-01', -111), // the next cycle's
    move('bank-diff-dec', '2026-12-02', 30, {
      type: 'adjustment',
      bankDifference: true,
    }), // the next cycle's
  ];
  const split = splitPeriodMovements(rows, closed);
  const tabs = periodTabs(split);

  it('"Gastos" lists only the charges', () => {
    assert.deepEqual(ids(tabs.charges), ['charge-oct']);
  });

  it('"Pagos al periodo" lists the payments, then refunds, adjustments and advances', () => {
    assert.deepEqual(ids(tabs.credits), [
      'pay-nov-28',
      'refund-nov',
      'bank-diff-oct',
      'advance-nov',
    ]);
    // Only the payments count as paid.
    assert.deepEqual(ids(split.payments), ['pay-nov-28']);
  });

  it('loses no movement between the two tabs', () => {
    const listed = [...ids(split.listed), ...ids(split.payments)].sort();
    assert.deepEqual(
      [...ids(tabs.charges), ...ids(tabs.credits)].sort(),
      listed,
    );
  });

  it('a running cycle lists its credits too', () => {
    const open = periodTabs(
      splitPeriodMovements(
        [move('refund', '2026-12-12', 50, { type: 'income' })],
        running,
      ),
    );
    assert.deepEqual(ids(open.credits), ['refund']);
  });
});
