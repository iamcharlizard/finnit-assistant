import { strict as assert } from 'node:assert';
import { describe, it } from 'node:test';

import {
  periodMovementsVariables,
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
