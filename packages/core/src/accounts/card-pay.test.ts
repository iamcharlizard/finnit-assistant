import { strict as assert } from 'node:assert';
import { describe, it } from 'node:test';

import { cardPayTarget } from './card-pay';
import type { ApiCardPeriod } from './card-period';

const period = (over: Partial<ApiCardPeriod>): ApiCardPeriod => ({
  id: 'c1:2026-11-07',
  accountId: 'c1',
  periodStart: '2026-10-08T00:00:00.000Z',
  statementDate: '2026-11-07T00:00:00.000Z',
  paymentDueDate: '2026-11-27T00:00:00.000Z',
  balanceAtStatement: 7000,
  pendingInstallments: 0,
  installmentsInCycle: 0,
  installmentBalance: 0,
  cashBalance: 7000,
  installments: [],
  noInterestPayment: 7000,
  minimumPayment: null,
  paid: 0,
  remaining: 7000,
  status: 'due',
  fromStatement: false,
  connected: false,
  interestEstimate: null,
  interestRecorded: false,
  interestCategoryId: null,
  interestRateAnnual: null,
  currency: 'MXN',
  ...over,
});

const open = period({
  id: 'c1:2026-12-07',
  periodStart: '2026-11-08T00:00:00.000Z',
  statementDate: '2026-12-07T00:00:00.000Z',
  paymentDueDate: '2026-12-27T00:00:00.000Z',
  balanceAtStatement: 1250.5,
  remaining: 0,
  status: 'open',
});

describe('the card payment at the top', () => {
  it('pays the cycle still to pay before the running one', () => {
    assert.deepEqual(cardPayTarget([open, period({ remaining: 4000 })]), {
      accountId: 'c1',
      amount: '4000.00',
      dueDate: '2026-11-27',
    });
  });

  it('takes the nearest due date, then the latest overdue cycle', () => {
    const older = period({
      id: 'c1:2026-10-07',
      paymentDueDate: '2026-10-27T00:00:00.000Z',
      status: 'unpaid',
      remaining: 300,
    });
    const oldest = period({
      id: 'c1:2026-09-07',
      paymentDueDate: '2026-09-27T00:00:00.000Z',
      status: 'unpaid',
      remaining: 100,
    });
    assert.equal(
      cardPayTarget([open, period({}), older])?.dueDate,
      '2026-11-27',
    );
    assert.equal(
      cardPayTarget([
        open,
        period({ status: 'paid', remaining: 0 }),
        older,
        oldest,
      ])?.amount,
      '300.00',
    );
  });

  it('falls back to the running cycle, and to nothing without cycles', () => {
    assert.deepEqual(
      cardPayTarget([open, period({ status: 'paid', remaining: 0 })]),
      {
        accountId: 'c1',
        amount: '1250.50',
        dueDate: '2026-12-27',
      },
    );
    assert.equal(
      cardPayTarget([{ ...open, balanceAtStatement: 0 }])?.amount,
      '',
    );
    assert.equal(cardPayTarget([]), null);
  });
});
