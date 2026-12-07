import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import {
  duePlanOf,
  onPaymentDay,
  paymentDayDates,
  planPersonalInstallments,
} from './charge-installments';
import { RecurringFrequency } from './enums';
import {
  allocateToItems,
  planReopenMove,
  lenderItemsOf,
  sortPayable,
  type PayableItem,
} from './lender-payment';
import { loanDueDatesBetween } from './loan-math';

const day = (iso: string) => new Date(`${iso}T00:00:00.000Z`);
const iso = (d: Date | null) => (d ? d.toISOString().slice(0, 10) : null);

describe('personal installments', () => {
  it('clamps the payment day to the month end (31 → Feb 28/29)', () => {
    assert.deepEqual(paymentDayDates(day('2027-01-05'), 31, 4).map(iso), [
      '2027-01-31',
      '2027-02-28',
      '2027-03-31',
      '2027-04-30',
    ]);
    assert.equal(iso(onPaymentDay(day('2028-02-01'), 30)), '2028-02-29');
  });

  it('plans installments at months on the payment day from the first month', () => {
    const rows = planPersonalInstallments(null, 'c1', {
      date: day('2026-12-01'),
      firstPaymentDate: day('2026-12-01'),
      totalToRepay: 1000,
      installments: 3,
      paymentDay: 2,
      installmentsPaid: 1,
    });
    assert.deepEqual(
      rows.map((r) => [r.id, iso(r.dueDate), r.amount, r.paidAmount]),
      [
        ['c1#1', '2026-12-02', 333.33, 333.33],
        ['c1#2', '2027-01-02', 333.33, 0],
        ['c1#3', '2027-02-02', 333.34, 0],
      ],
    );
  });

  it('plans a single deadline and an amount without one', () => {
    const deadline = {
      date: day('2026-12-01'),
      firstPaymentDate: day('2026-12-15'),
      totalToRepay: 1000,
      installments: 1,
    };
    assert.equal(duePlanOf(deadline), 'date');
    assert.deepEqual(
      planPersonalInstallments(null, 'c2', deadline).map((r) => [
        r.id,
        iso(r.dueDate),
        r.amount,
      ]),
      [['c2#1', '2026-12-15', 1000]],
    );
    const undated = {
      date: day('2026-12-01'),
      firstPaymentDate: null,
      totalToRepay: 2000,
      installments: null,
    };
    assert.equal(duePlanOf(undated), 'none');
    assert.deepEqual(
      planPersonalInstallments(null, 'c3', undated).map((r) => [
        r.id,
        iso(r.dueDate),
        r.amount,
      ]),
      [['c3#1', null, 2000]],
    );
  });

  it('keeps older charges at months on the loan schedule', () => {
    const rule = {
      frequency: RecurringFrequency.monthly,
      interval: 1,
      startDate: day('2026-01-15'),
    };
    const rows = planPersonalInstallments(rule, 'c4', {
      date: day('2026-01-10'),
      firstPaymentDate: null,
      totalToRepay: 300,
      installments: 3,
    });
    assert.deepEqual(
      rows.map((r) => iso(r.dueDate)),
      ['2026-01-15', '2026-02-15', '2026-03-15'],
    );
  });

  it('lists a loan scheduled by its charges on its installment dates', () => {
    const rule = {
      frequency: RecurringFrequency.monthly,
      interval: 1,
      startDate: day('2026-01-15'),
    };
    const amounts = new Map([
      [day('2026-12-02').getTime(), 10],
      [day('2026-12-15').getTime(), 20],
      [day('2027-03-02').getTime(), 30],
    ]);
    assert.deepEqual(
      loanDueDatesBetween(
        rule,
        amounts,
        day('2026-12-01'),
        day('2027-01-31'),
      ).map(iso),
      ['2026-12-02', '2026-12-15'],
    );
    assert.equal(
      loanDueDatesBetween(rule, null, day('2026-12-01'), day('2027-01-31'))
        .length,
      2,
    );
  });
});

const items: PayableItem[] = [
  { id: 'undated', debtId: 'a', due: 2000, dueDate: null },
  { id: 'deadline', debtId: 'a', due: 1000, dueDate: '2026-12-15' },
  { id: 'lav1', debtId: 'b', due: 500, dueDate: '2026-12-02' },
  { id: 'lav2', debtId: 'b', due: 500, dueDate: '2027-01-02' },
];

describe('allocateToItems', () => {
  it('sorts dated first, undated last', () => {
    assert.deepEqual(
      sortPayable(items).map((i) => i.id),
      ['lav1', 'deadline', 'lav2', 'undated'],
    );
  });

  it('pays the ticked items exactly', () => {
    const result = allocateToItems({
      amount: 1500,
      items,
      picked: ['deadline', 'lav1'],
    });
    assert.equal(result.error, null);
    assert.deepEqual(
      result.allocations.map((a) => [a.id, a.amount, a.settles]),
      [
        ['lav1', 500, true],
        ['deadline', 1000, true],
      ],
    );
    assert.deepEqual(result.byDebt, [
      { debtId: 'b', amount: 500 },
      { debtId: 'a', amount: 1000 },
    ]);
  });

  it('leaves the last ticked item paid in part when short', () => {
    const result = allocateToItems({
      amount: 800,
      items,
      picked: ['deadline', 'lav1'],
    });
    assert.equal(result.error, null);
    assert.equal(result.partialId, 'deadline');
    assert.equal(result.shortfall, 700);
    assert.deepEqual(
      result.allocations.map((a) => [a.id, a.amount]),
      [
        ['lav1', 500],
        ['deadline', 300],
      ],
    );
  });

  it('asks for a receiver when money is left, and gives it the rest', () => {
    assert.equal(
      allocateToItems({ amount: 3000, items, picked: ['lav1'] }).error,
      'needsReceiver',
    );
    const result = allocateToItems({
      amount: 1200,
      items,
      picked: ['lav1'],
      receiverId: 'deadline',
    });
    assert.equal(result.error, null);
    assert.equal(result.surplus, 700);
    assert.equal(result.partialId, 'deadline');
    assert.deepEqual(
      result.allocations.map((a) => [a.id, a.amount, a.settles]),
      [
        ['lav1', 500, true],
        ['deadline', 700, false],
      ],
    );
  });

  it('refuses a receiver that cannot take everything left, or a ticked one', () => {
    const overflow = allocateToItems({
      amount: 2000,
      items,
      picked: ['lav1'],
      receiverId: 'deadline',
    });
    assert.equal(overflow.error, 'receiverOverflow');
    assert.equal(overflow.leftover, 500);
    assert.equal(
      allocateToItems({
        amount: 900,
        items,
        picked: ['lav1'],
        receiverId: 'lav1',
      }).error,
      'invalidReceiver',
    );
    assert.equal(
      allocateToItems({ amount: 100, items, picked: ['nope'] }).error,
      'invalidItem',
    );
  });

  it('applies an abono oldest first, undated last, then the extras', () => {
    const result = allocateToItems({ amount: 2100, items, picked: [] });
    assert.equal(result.error, null);
    assert.deepEqual(
      result.allocations.map((a) => [a.id, a.amount]),
      [
        ['lav1', 500],
        ['deadline', 1000],
        ['lav2', 500],
        ['undated', 100],
      ],
    );
    const extra = allocateToItems({
      amount: 4100,
      items,
      picked: [],
      extras: [{ debtId: 'c', amount: 200 }],
    });
    assert.equal(extra.error, null);
    assert.deepEqual(extra.extras, [{ debtId: 'c', amount: 100 }]);
    assert.equal(
      allocateToItems({ amount: 4001, items, picked: [] }).error,
      'overBalance',
    );
  });
});

describe('lenderItemsOf', () => {
  it('lists open installments and scheduled payments with overdue ones', () => {
    const [byCharges, agreed] = lenderItemsOf(
      [
        {
          id: 'a',
          name: 'Préstamo de Oscar',
          installmentAmount: null,
          balance: 2500,
          charges: [
            {
              id: 'c1',
              date: '2026-11-01',
              description: 'Lavadora',
              installments: 2,
              schedule: [
                {
                  id: 'c1#1',
                  number: 1,
                  dueDate: '2026-12-02',
                  amount: 500,
                  paidAmount: 500,
                },
                {
                  id: 'c1#2',
                  number: 2,
                  dueDate: '2027-01-02',
                  amount: 500,
                  paidAmount: 0,
                },
              ],
            },
            {
              id: 'c0',
              date: '2026-10-01',
              description: null,
              installments: null,
              schedule: [
                {
                  id: 'c0#1',
                  number: 1,
                  dueDate: null,
                  amount: 2000,
                  paidAmount: 0,
                },
              ],
            },
          ],
          occurrences: [],
        },
        {
          id: 'b',
          name: 'Préstamo de Ana',
          installmentAmount: 100,
          balance: 1000,
          charges: [],
          occurrences: [
            {
              id: 'o1',
              dueDate: '2026-12-01',
              expectedAmount: 100,
              paidAmount: 40,
              status: 'missed',
            },
          ],
        },
      ],
      '2027-01-03',
    );
    assert.deepEqual(
      byCharges!.items.map((i) => [
        i.id,
        i.due,
        i.overdue,
        `${i.number}/${i.of}`,
      ]),
      [
        ['c1#2', 500, true, '2/2'],
        ['c0#1', 2000, false, '1/1'],
      ],
    );
    assert.equal(byCharges!.extra, 0);
    assert.deepEqual(
      agreed!.items.map((i) => [i.id, i.kind, i.due, i.paid]),
      [['o1', 'occurrence', 60, 40]],
    );
    assert.equal(agreed!.extra, 940);
  });
});

describe('planReopenMove', () => {
  const items: PayableItem[] = [
    { id: 'a1', debtId: 'A', due: 300, dueDate: '2027-01-02' },
    { id: 'a2', debtId: 'A', due: 300, dueDate: '2027-02-02' },
    { id: 'b1', debtId: 'B', due: 1000, dueDate: null },
  ];
  const freed = [
    { paymentId: 'pA', debtId: 'A', amount: 200 },
    { paymentId: 'pA2', debtId: 'A', amount: 250 },
  ];

  it('moves everything to the receiver, the same loan first', () => {
    const plan = planReopenMove({ freed, items, receiverId: 'a2' });
    assert.equal(plan.error, 'receiverOverflow');
    const ok = planReopenMove({
      freed: [{ paymentId: 'pA', debtId: 'A', amount: 250 }],
      items,
      receiverId: 'b1',
    });
    assert.equal(ok.error, null);
    assert.deepEqual(ok.moves, [
      {
        paymentId: 'pA',
        fromDebtId: 'A',
        toDebtId: 'B',
        itemId: 'b1',
        amount: 250,
        settles: false,
      },
    ]);
  });

  it('fills the ticked items, then the receiver', () => {
    const plan = planReopenMove({
      freed,
      items,
      itemIds: ['a2'],
      receiverId: 'b1',
    });
    assert.equal(plan.error, null);
    assert.equal(plan.amount, 450);
    assert.deepEqual(
      plan.moves.map((m) => [m.paymentId, m.itemId, m.amount, m.settles]),
      [
        ['pA', 'a2', 200, true],
        ['pA2', 'a2', 100, true],
        ['pA2', 'b1', 150, false],
      ],
    );
    assert.equal(
      planReopenMove({ freed, items, itemIds: ['a2'] }).error,
      'needsReceiver',
    );
  });

  it('without a choice goes oldest first; nowhere to go is an error', () => {
    const plan = planReopenMove({ freed, items });
    assert.equal(plan.error, null);
    assert.deepEqual(
      plan.moves.map((m) => [m.itemId, m.amount]),
      [
        ['a1', 200],
        ['a1', 100],
        ['a2', 150],
      ],
    );
    assert.equal(
      planReopenMove({ freed, items: [] }).error,
      'nothingToReceive',
    );
    // A loan's balance beyond its items can take it.
    const extra = planReopenMove({
      freed,
      items: [],
      extras: [{ debtId: 'A', amount: 1000 }],
    });
    assert.deepEqual(
      extra.moves.map((m) => [m.itemId, m.toDebtId, m.amount]),
      [
        [null, 'A', 200],
        [null, 'A', 250],
      ],
    );
  });

  it('refuses a receiver that is not open', () => {
    assert.equal(
      planReopenMove({ freed, items, receiverId: 'zz' }).error,
      'invalidReceiver',
    );
  });
});
