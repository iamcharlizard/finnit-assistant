import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import {
  comparePayoff,
  isNonAmortizing,
  orderForStrategy,
  PAYOFF_MAX_MONTHS,
  simulatePayoff,
  type PayoffDebt,
} from './payoff';

const debt = (
  id: string,
  balance: number,
  minPayment: number,
  monthlyRate = 0,
): PayoffDebt => ({ id, balance, minPayment, monthlyRate });

describe('simulatePayoff', () => {
  const cases: {
    name: string;
    debts: PayoffDebt[];
    extra: number;
    expected: [string, number | null, number][];
  }[] = [
    {
      name: 'no interest',
      debts: [debt('a', 1000, 100)],
      extra: 0,
      expected: [['a', 10, 0]],
    },
    {
      name: 'with interest',
      debts: [debt('a', 1000, 100, 0.01)],
      extra: 0,
      expected: [['a', 11, 58.98]],
    },
    {
      name: 'rolls a paid-off minimum over to the next debt',
      debts: [debt('a', 300, 100), debt('b', 1000, 100)],
      extra: 0,
      expected: [
        ['a', 3, 0],
        ['b', 7, 0],
      ],
    },
    {
      name: 'an already paid debt',
      debts: [debt('a', 0, 100)],
      extra: 0,
      expected: [['a', 0, 0]],
    },
    {
      name: 'nothing paid ever',
      debts: [debt('a', 1000, 0)],
      extra: 0,
      expected: [['a', null, 0]],
    },
    { name: 'no debts', debts: [], extra: 500, expected: [] },
  ];
  for (const c of cases) {
    it(c.name, () => {
      assert.deepEqual(
        simulatePayoff(c.debts, c.extra).map((r) => [
          r.id,
          r.months,
          r.totalInterest,
        ]),
        c.expected,
      );
    });
  }

  it('stops at the limit when interest outgrows the payment', () => {
    const [result] = simulatePayoff([debt('a', 10000, 100, 0.02)], 0);
    assert.equal(result!.months, null);
    assert.ok(result!.totalInterest > 0);
    assert.equal(PAYOFF_MAX_MONTHS, 600);
  });
});

describe('orderForStrategy', () => {
  const debts = [
    debt('x', 5000, 100, 0.02),
    debt('y', 1000, 100, 0.01),
    debt('z', 2000, 100, 0.02),
    debt('w', 0, 100, 0.05),
    debt('v', 1000, 100, 0.01),
  ];
  const cases: [string, 'avalanche' | 'snowball', string[]][] = [
    [
      'avalanche: highest rate, then smaller balance; paid last',
      'avalanche',
      ['z', 'x', 'y', 'v', 'w'],
    ],
    [
      'snowball: smallest balance, then higher rate; paid last',
      'snowball',
      ['y', 'v', 'z', 'x', 'w'],
    ],
  ];
  for (const [name, strategy, expected] of cases) {
    it(name, () => {
      assert.deepEqual(
        orderForStrategy(debts, strategy).map((d) => d.id),
        expected,
      );
    });
  }

  it('does not change the input', () => {
    orderForStrategy(debts, 'snowball');
    assert.deepEqual(
      debts.map((d) => d.id),
      ['x', 'y', 'z', 'w', 'v'],
    );
  });
});

describe('comparePayoff', () => {
  it('pays faster than the minimums and dates the series', () => {
    const result = comparePayoff({
      debts: [debt('B', 1000, 100), debt('A', 300, 100)],
      extraMonthly: 100,
      startMonth: '2027-01',
    });
    assert.deepEqual(result.avalanche.order, ['A', 'B']);
    assert.equal(result.avalanche.months, 5);
    assert.deepEqual(
      result.avalanche.series.map((p) => [p.index, p.month, p.balance]),
      [
        [0, '2026-12', 1300],
        [1, '2027-01', 1000],
        [2, '2027-02', 700],
        [3, '2027-03', 400],
        [4, '2027-04', 100],
        [5, '2027-05', 0],
      ],
    );
    assert.deepEqual(
      result.avalanche.debts.map((d) => [d.id, d.months, d.payoffMonth]),
      [
        ['A', 2, '2027-02'],
        ['B', 5, '2027-05'],
      ],
    );
    assert.equal(result.baseline.months, 10);
    assert.deepEqual(
      result.baseline.series.slice(0, 5).map((p) => p.balance),
      [1300, 1100, 900, 700, 600],
    );
    assert.equal(result.baseline.series.length, 11);
    assert.equal(result.best, 'avalanche'); // a tie goes to avalanche
    assert.deepEqual(result.interestSaved, { avalanche: 0, snowball: 0 });
    assert.deepEqual(result.monthsSaved, { avalanche: 5, snowball: 5 });
  });

  it('avalanche saves more interest than snowball when rates differ', () => {
    const result = comparePayoff({
      debts: [debt('A', 1000, 50, 0.03), debt('B', 500, 50, 0.01)],
      extraMonthly: 100,
    });
    assert.deepEqual(result.avalanche.order, ['A', 'B']);
    assert.deepEqual(result.snowball.order, ['B', 'A']);
    assert.equal(result.avalanche.totalInterest, 160.66);
    assert.equal(result.snowball.totalInterest, 197.56);
    assert.equal(result.baseline.totalInterest, 579.39);
    assert.equal(result.best, 'avalanche');
    assert.deepEqual(result.interestSaved, {
      avalanche: 418.73,
      snowball: 381.83,
    });
    assert.equal(result.avalanche.series[0]!.month, null);
    assert.equal(result.avalanche.debts[0]!.payoffMonth, null);
  });

  it('reports never-ending plans as null months', () => {
    const result = comparePayoff({
      debts: [debt('a', 10000, 100, 0.02)],
      extraMonthly: 0,
    });
    assert.equal(result.baseline.months, null);
    assert.equal(result.avalanche.months, null);
    assert.deepEqual(result.monthsSaved, { avalanche: null, snowball: null });
    assert.deepEqual(result.interestSaved, {
      avalanche: null,
      snowball: null,
    });
    assert.equal(result.avalanche.debts[0]!.payoffMonth, null);
    assert.deepEqual(result.nonAmortizing, ['a']); // 100 < 200 of interest
  });

  it('flags debts whose minimum does not cover the interest, and gives no interest saved against a never-ending baseline', () => {
    const result = comparePayoff({
      debts: [
        debt('zero', 5000, 0, 0.02), // no minimum at all
        debt('short', 10000, 150, 0.02), // 150 < 200 of interest
        debt('ok', 1000, 100, 0.01),
        debt('paid', 0, 0, 0.03),
      ],
      extraMonthly: 2000,
    });
    assert.deepEqual(result.nonAmortizing, ['zero', 'short']);
    assert.equal(result.baseline.months, null);
    assert.notEqual(result.avalanche.months, null);
    assert.deepEqual(result.interestSaved, {
      avalanche: null,
      snowball: null,
    });
    assert.deepEqual(result.monthsSaved, { avalanche: null, snowball: null });
  });

  it('isNonAmortizing: a minimum equal to the interest never lowers the balance', () => {
    assert.equal(isNonAmortizing(debt('a', 1000, 20, 0.02)), true);
    assert.equal(isNonAmortizing(debt('a', 1000, 20.01, 0.02)), false);
    assert.equal(isNonAmortizing(debt('a', 1000, 0, 0)), true);
    assert.equal(isNonAmortizing(debt('a', 0, 0, 0.02)), false);
  });

  it('handles no debts', () => {
    const result = comparePayoff({ debts: [], extraMonthly: 100 });
    assert.equal(result.avalanche.months, 0);
    assert.equal(result.baseline.months, 0);
    assert.deepEqual(result.baseline.series, [
      { index: 0, month: null, balance: 0 },
    ]);
    assert.deepEqual(result.avalanche.series, [
      { index: 0, month: null, balance: 0 },
    ]);
  });
});
