import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import {
  financialHealth,
  healthBlock,
  healthLevel,
  type FinancialHealthInput,
} from './financial-health';

const solid: FinancialHealthInput = {
  monthlyIncome: 50000,
  monthlyExpenses: 35000,
  monthlyDebtPayments: 5000,
  liquidBalance: 400000,
  essentialMonthlySpend: 20000,
  cardUsedPct: 10,
  overdue: { count: 0, amount: 0, maxDaysLate: 0 },
  budgetAdherence: 1,
  projectedMinBalance: 50000,
  bufferAmount: 10000,
  monthsOfData: 6,
  currency: 'MXN',
};

const middling: FinancialHealthInput = {
  monthlyIncome: 40000,
  monthlyExpenses: 40000, // savings 0% → 35
  monthlyDebtPayments: 14000, // 35% → 60
  liquidBalance: 40000,
  essentialMonthlySpend: 20000, // 2 months → 50
  cardUsedPct: 50, // → 60
  overdue: { count: 1, amount: 900, maxDaysLate: 10 }, // → 75
  budgetAdherence: 0.8, // → 80
  projectedMinBalance: 5000, // half the buffer → 75
  bufferAmount: 10000,
  monthsOfData: 6,
  currency: 'MXN',
};

const byKey = (input: FinancialHealthInput) =>
  Object.fromEntries(financialHealth(input).factors.map((f) => [f.key, f]));

describe('healthLevel', () => {
  const cases: [number, string][] = [
    [0, 'critical'],
    [34, 'critical'],
    [35, 'fragile'],
    [49, 'fragile'],
    [50, 'stable'],
    [64, 'stable'],
    [65, 'healthy'],
    [79, 'healthy'],
    [80, 'solid'],
    [100, 'solid'],
  ];
  for (const [score, level] of cases) {
    it(`${score} → ${level}`, () => assert.equal(healthLevel(score), level));
  }
});

describe('financialHealth', () => {
  it('scores a solid situation 100 with the base weights and no levers', () => {
    const result = financialHealth(solid);
    assert.equal(result.score, 100);
    assert.equal(result.level, 'solid');
    assert.equal(result.confidence, 'normal');
    assert.deepEqual(result.missing, []);
    assert.deepEqual(result.caps, []);
    assert.deepEqual(
      result.factors.map((f) => [f.key, f.score, f.weight, f.status, f.lever]),
      [
        ['savingsRate', 100, 20, 'good', undefined],
        ['debtToIncome', 100, 20, 'good', undefined],
        ['emergencyFund', 100, 20, 'good', undefined],
        ['overduePayments', 100, 15, 'good', undefined],
        ['cashCrunch', 100, 10, 'good', undefined],
        ['cardUtilization', 100, 10, 'good', undefined],
        ['budgetAdherence', 100, 5, 'good', undefined],
      ],
    );
  });

  it('interpolates every factor and gives each lever its real gain', () => {
    const result = financialHealth(middling);
    // 35·20 + 60·20 + 50·20 + 75·15 + 75·10 + 60·10 + 80·5 = 5775 → 57.75
    assert.equal(result.score, 58);
    assert.equal(result.level, 'stable');
    const f = byKey(middling);
    const rows: [string, number, string, unknown, unknown, number][] = [
      [
        'savingsRate',
        35,
        'poor',
        { kind: 'percent', value: 0 },
        { kind: 'percent', value: 10 },
        7,
      ],
      [
        'debtToIncome',
        60,
        'fair',
        { kind: 'percent', value: 35 },
        { kind: 'percent', value: 20 },
        8,
      ],
      [
        'emergencyFund',
        50,
        'fair',
        { kind: 'number', value: 2, unit: 'months' },
        { kind: 'number', value: 3, unit: 'months' },
        4,
      ],
      [
        'overduePayments',
        75,
        'good',
        { kind: 'number', value: 1, unit: 'count' },
        { kind: 'number', value: 0, unit: 'count' },
        4,
      ],
      [
        'cashCrunch',
        75,
        'good',
        { kind: 'money', amount: 5000, currency: 'MXN' },
        { kind: 'money', amount: 10000, currency: 'MXN' },
        2,
      ],
      [
        'cardUtilization',
        60,
        'fair',
        { kind: 'percent', value: 50 },
        { kind: 'percent', value: 30 },
        4,
      ],
      [
        'budgetAdherence',
        80,
        'good',
        { kind: 'percent', value: 80 },
        { kind: 'percent', value: 100 },
        1,
      ],
    ];
    for (const [key, score, status, value, target, points] of rows) {
      const factor = f[key]!;
      assert.equal(factor.score, score, key);
      assert.equal(factor.status, status, key);
      assert.deepEqual(factor.value, value, key);
      assert.deepEqual(factor.lever, { target, points }, key);
    }
    assert.equal(f.savingsRate!.contribution, 7);
    assert.equal(f.overduePayments!.contribution, 11.25);
  });

  it('scores a stated income of 0 (a simulation) as the worst, not as missing', () => {
    const input: FinancialHealthInput = {
      ...solid,
      monthlyIncome: 0,
      incomeIsSet: true,
    };
    const factors = byKey(input);
    assert.equal(factors.savingsRate.score, 0);
    assert.deepEqual(factors.savingsRate.value, { kind: 'percent', value: -100 });
    assert.equal(factors.debtToIncome.score, 0);
    assert.ok(!financialHealth(input).missing.includes('savingsRate'));
    // Unknown (no income recorded): still left out.
    assert.ok(
      financialHealth({ ...input, incomeIsSet: false }).missing.includes(
        'savingsRate',
      ),
    );
  });

  it('reweights missing factors (zero income, no cards, budgets or projection)', () => {
    const input: FinancialHealthInput = {
      ...solid,
      monthlyIncome: 0,
      monthlyExpenses: 10000,
      essentialMonthlySpend: null,
      liquidBalance: 30000, // 3 months → 70
      cardUsedPct: null,
      budgetAdherence: null,
      projectedMinBalance: null,
      monthsOfData: 1,
    };
    const result = financialHealth(input);
    // (70·20 + 100·15) / 35 = 82.86
    assert.equal(result.score, 83);
    assert.equal(result.level, 'solid');
    assert.equal(result.confidence, 'low');
    assert.deepEqual(result.missing, [
      'savingsRate',
      'debtToIncome',
      'cashCrunch',
      'cardUtilization',
      'budgetAdherence',
    ]);
    const weights = result.factors.map((f) => f.weight);
    assert.deepEqual(weights, [0, 0, 57, 43, 0, 0, 0]);
    assert.equal(
      weights.reduce((s, w) => s + w, 0),
      100,
    );
    const missing = result.factors.find((f) => f.key === 'cardUtilization')!;
    assert.deepEqual(missing, {
      key: 'cardUtilization',
      value: null,
      score: 0,
      weight: 0,
      status: 'missing',
      contribution: 0,
    });
  });

  it('gives 0 and critical when every factor is missing', () => {
    const result = financialHealth({
      ...solid,
      monthlyIncome: 0,
      monthlyExpenses: 0,
      essentialMonthlySpend: 0,
      cardUsedPct: null,
      overdue: null,
      budgetAdherence: null,
      projectedMinBalance: null,
      monthsOfData: 0,
    });
    assert.equal(result.score, 0);
    assert.equal(result.level, 'critical');
    assert.equal(result.confidence, 'low');
    assert.equal(result.missing.length, 7);
    assert.ok(
      result.factors.every((f) => f.weight === 0 && f.status === 'missing'),
    );
  });

  const capCases: {
    name: string;
    input: FinancialHealthInput;
    caps: string[];
    factor: string;
    points: number;
  }[] = [
    {
      name: 'a payment over 30 days late',
      input: { ...solid, overdue: { count: 1, amount: 500, maxDaysLate: 45 } },
      caps: ['overdue_30_days'],
      factor: 'overduePayments',
      points: 51, // 100 uncapped − 49
    },
    {
      name: 'a negative projection',
      input: { ...solid, projectedMinBalance: -1000 },
      caps: ['negative_projection'],
      factor: 'cashCrunch',
      points: 46, // reaching 0 scores 50 → 95 uncapped − 49
    },
  ];
  for (const c of capCases) {
    it(`caps at fragile with ${c.name}`, () => {
      const result = financialHealth(c.input);
      assert.equal(result.score, 49);
      assert.equal(result.level, 'fragile');
      assert.deepEqual(result.caps, c.caps);
      assert.equal(byKey(c.input)[c.factor]!.lever!.points, c.points);
    });
  }

  it('scores overdue items 25 points each, not below zero', () => {
    const scoreOf = (count: number, maxDaysLate: number) =>
      byKey({ ...solid, overdue: { count, amount: 1, maxDaysLate } })
        .overduePayments!.score;
    assert.deepEqual(
      [
        scoreOf(0, 0),
        scoreOf(1, 5),
        scoreOf(2, 30),
        scoreOf(5, 5),
        scoreOf(1, 31),
      ],
      [100, 75, 50, 0, 0],
    );
  });

  const lineCases: {
    name: string;
    patch: Partial<FinancialHealthInput>;
    key: string;
    score: number;
    target?: unknown;
  }[] = [
    {
      name: 'savings at −20%',
      patch: { monthlyExpenses: 60000 },
      key: 'savingsRate',
      score: 0,
      target: { kind: 'percent', value: 0 },
    },
    {
      name: 'savings at 15%',
      patch: { monthlyExpenses: 42500 },
      key: 'savingsRate',
      score: 85,
      target: { kind: 'percent', value: 20 },
    },
    {
      name: 'DTI at 60%',
      patch: { monthlyDebtPayments: 30000 },
      key: 'debtToIncome',
      score: 0,
      target: { kind: 'percent', value: 35 },
    },
    {
      name: 'card at 95%',
      patch: { cardUsedPct: 95 },
      key: 'cardUtilization',
      score: 0,
      target: { kind: 'percent', value: 50 },
    },
    {
      name: 'card at 70%',
      patch: { cardUsedPct: 70 },
      key: 'cardUtilization',
      score: 30,
      target: { kind: 'percent', value: 50 },
    },
    {
      name: 'no liquid money',
      patch: { liquidBalance: -500 },
      key: 'emergencyFund',
      score: 0,
      target: { kind: 'number', value: 1, unit: 'months' },
    },
    {
      name: 'a projection without buffer',
      patch: { projectedMinBalance: 0, bufferAmount: 0 },
      key: 'cashCrunch',
      score: 100,
    },
    {
      name: 'budgets over 1',
      patch: { budgetAdherence: 1.4 },
      key: 'budgetAdherence',
      score: 100,
    },
  ];
  for (const c of lineCases) {
    it(`scores ${c.name}`, () => {
      const factor = byKey({ ...solid, ...c.patch })[c.key]!;
      assert.equal(factor.score, c.score);
      assert.deepEqual(factor.lever?.target, c.target);
    });
  }

  it('rounds money values to cents', () => {
    const factor = byKey({
      ...solid,
      projectedMinBalance: 1234.567,
    }).cashCrunch!;
    assert.deepEqual(factor.value, {
      kind: 'money',
      amount: 1234.57,
      currency: 'MXN',
    });
  });
});

describe('healthBlock', () => {
  it('drops the contribution and keeps the view fields', () => {
    const block = healthBlock(financialHealth(middling), 'b1');
    assert.equal(block.kind, 'health');
    assert.equal(block.id, 'b1');
    assert.equal(block.score, 58);
    assert.equal(block.level, 'stable');
    assert.equal(block.confidence, 'normal');
    assert.ok(block.factors.every((f) => !('contribution' in f)));
    assert.deepEqual(block.factors[6], {
      key: 'budgetAdherence',
      value: { kind: 'percent', value: 80 },
      score: 80,
      weight: 5,
      status: 'good',
      lever: { target: { kind: 'percent', value: 100 }, points: 1 },
    });
  });
});
