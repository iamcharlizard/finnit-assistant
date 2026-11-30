import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import {
  installmentDateFits,
  installmentId,
  installmentsTotal,
  isInstallmentPaid,
  moveInstallment,
  planInstallments,
  rebuildInstallments,
  spreadDifference,
} from './charge-installments';
import { RecurringFrequency } from './enums';
import { chargeInstallments } from './loan-math';
import { dueDatesAfter, type ScheduleRule } from './schedule';

const day = (iso: string) => new Date(`${iso}T00:00:00.000Z`);
const rule: ScheduleRule = { frequency: RecurringFrequency.monthly, interval: 1, startDate: day('2026-01-15') };
const terms = { date: day('2026-01-10'), firstPaymentDate: null, totalToRepay: 1000, installments: 3 };

describe('planInstallments', () => {
  it('splits the total over the loan dates after the purchase', () => {
    const rows = planInstallments(rule, 'c1', terms);
    assert.deepEqual(
      rows.map((r) => [r.id, r.dueDate.toISOString().slice(0, 10), r.amount]),
      [
        ['c1#1', '2026-01-15', 333.33],
        ['c1#2', '2026-02-15', 333.33],
        ['c1#3', '2026-03-15', 333.34],
      ],
    );
    assert.equal(installmentId('c1', 2), 'c1#2');
  });
});

describe('chargeInstallments with stored rows', () => {
  it('uses the stored dates and amounts instead of the terms', () => {
    const schedule = [
      { id: 'c1#1', number: 1, dueDate: day('2026-01-15'), amount: '500' },
      { id: 'c1#2', number: 2, dueDate: day('2026-03-15'), amount: 500 },
    ];
    const byDate = chargeInstallments(rule, [{ ...terms, installments: 2, chargeId: 'c1', schedule, installmentsPaid: 1 }]);
    const march = byDate.get(day('2026-03-15').getTime())!;
    assert.equal(march[0]!.amount, 500);
    assert.equal(march[0]!.id, 'c1#2');
    assert.equal(byDate.has(day('2026-02-15').getTime()), false);
    assert.equal(byDate.get(day('2026-01-15').getTime())![0]!.paid, true);
  });
});

describe('rebuildInstallments', () => {
  it('keeps the paid ones and splits what is left over the rest', () => {
    const existing = [
      { id: 'c1#1', number: 1, dueDate: day('2026-01-15'), amount: 400 },
      { id: 'c1#2', number: 2, dueDate: day('2026-02-15'), amount: 300 },
      { id: 'c1#3', number: 3, dueDate: day('2026-03-15'), amount: 300 },
    ];
    const paid = new Set([day('2026-01-15').getTime()]);
    const { rows, remove } = rebuildInstallments(rule, 'c1', { ...terms, totalToRepay: 1200, installments: 2 }, existing, paid);
    assert.deepEqual(
      rows.map((r) => [r.number, r.amount]),
      [
        [1, 400],
        [2, 800],
      ],
    );
    assert.deepEqual(remove, ['c1#3']);
  });
});

describe('spreadDifference', () => {
  it('spreads what is missing over the open ones', () => {
    const rows = [
      { id: 'a', number: 1, dueDate: day('2026-01-15'), amount: 100 },
      { id: 'b', number: 2, dueDate: day('2026-02-15'), amount: 100 },
      { id: 'c', number: 3, dueDate: day('2026-03-15'), amount: 100 },
    ];
    const changed = spreadDifference(rows, 400, (r) => r.number === 1)!;
    assert.deepEqual(
      changed.map((r) => r.amount),
      [150, 150],
    );
    assert.equal(installmentsTotal([...rows.slice(0, 1), ...changed]), 400);
    assert.equal(
      spreadDifference(rows, 0, () => false),
      null,
    );
  });
});

describe('moving an installment', () => {
  const rows = planInstallments(rule, 'c1', terms);
  it('only between its neighbours unless the next ones move too', () => {
    assert.equal(installmentDateFits(rows, 2, day('2026-03-15'), false), false);
    assert.equal(installmentDateFits(rows, 2, day('2026-03-15'), true), true);
    assert.equal(installmentDateFits(rows, 2, day('2026-01-15'), true), false);
  });
  it('shifts the following ones by the same number of due dates', () => {
    const dates = dueDatesAfter(rule, day('2026-01-01'), 12);
    const changed = moveInstallment(rows, 2, day('2026-03-15'), 300, true, dates);
    assert.deepEqual(
      changed.map((r) => [r.number, r.dueDate.toISOString().slice(0, 10), r.amount]),
      [
        [2, '2026-03-15', 300],
        [3, '2026-04-15', 333.34],
      ],
    );
  });
  it('treats paid ones as settled', () => {
    assert.equal(isInstallmentPaid(rows[0]!, 1, new Set()), true);
    assert.equal(isInstallmentPaid(rows[1]!, 0, new Set([rows[1]!.dueDate.getTime()])), true);
    assert.equal(isInstallmentPaid(rows[2]!, 0, new Set()), false);
  });
});
