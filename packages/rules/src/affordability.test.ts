import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import {
  affordability,
  type AffordabilityBaseline,
  type Purchase,
} from './affordability';
import type { FinancialHealthInput } from './financial-health';

const today = '2026-12-07';
const baseline: AffordabilityBaseline = {
  monthlyIncome: 30000,
  monthlyExpenses: 25000,
  monthlyDebtPayments: 3000,
  liquidBalance: 20000,
  essentialMonthlySpend: 15000,
  currency: 'MXN',
};

describe('affordability', () => {
  const cases: {
    name: string;
    purchase: Purchase;
    base?: AffordabilityBaseline;
    verdict: string;
    reasons: string[];
    cost: Record<string, number | null>;
    after: {
      minBalance: number;
      savingsRate: number | null;
      debtToIncome: number | null;
      firstNegativeMonth?: string | null;
    };
  }[] = [
    {
      name: 'a one-off that leaves a month of essentials',
      purchase: { kind: 'one_off', amount: 10000, date: '2026-12-20' },
      verdict: 'comfortable',
      reasons: ['fits'],
      cost: {
        upfront: 10000,
        monthly: 0,
        months: null,
        total: 10000,
        interest: 0,
      },
      after: { minBalance: 15000, savingsRate: 16.7, debtToIncome: 10 },
    },
    {
      name: 'a one-off that thins the cushion',
      purchase: { kind: 'one_off', amount: 11000, date: '2026-12-20' },
      verdict: 'risky',
      reasons: ['thin_cushion'],
      cost: {
        upfront: 11000,
        monthly: 0,
        months: null,
        total: 11000,
        interest: 0,
      },
      after: { minBalance: 14000, savingsRate: 16.7, debtToIncome: 10 },
    },
    {
      name: 'a one-off that goes negative',
      purchase: { kind: 'one_off', amount: 30000, date: '2026-11-01' },
      verdict: 'not_affordable',
      reasons: ['negative_balance'],
      cost: {
        upfront: 30000,
        monthly: 0,
        months: null,
        total: 30000,
        interest: 0,
      },
      after: {
        minBalance: -5000,
        savingsRate: 16.7,
        debtToIncome: 10,
        firstNegativeMonth: '2026-12',
      },
    },
    {
      name: 'a recurring expense that drops savings under 10%',
      purchase: { kind: 'recurring', amount: 2500, date: '2027-01-15' },
      verdict: 'tight',
      reasons: ['low_savings'],
      cost: {
        upfront: 0,
        monthly: 2500,
        months: null,
        total: 30000,
        interest: 0,
      },
      after: { minBalance: 25000, savingsRate: 8.3, debtToIncome: 10 },
    },
    {
      name: 'a weekly recurring expense',
      purchase: {
        kind: 'recurring',
        amount: 100,
        date: '2026-12-07',
        frequencyMonthly: 4.33,
      },
      verdict: 'comfortable',
      reasons: ['fits'],
      cost: {
        upfront: 0,
        monthly: 433,
        months: null,
        total: 5196,
        interest: 0,
      },
      after: { minBalance: 24567, savingsRate: 15.2, debtToIncome: 10 },
    },
    {
      name: 'an interest-free loan',
      purchase: { kind: 'loan', amount: 24000, date: '2026-12-10', months: 12 },
      verdict: 'comfortable',
      reasons: ['fits'],
      cost: {
        upfront: 0,
        monthly: 2000,
        months: 12,
        total: 24000,
        interest: 0,
      },
      after: { minBalance: 25000, savingsRate: 10, debtToIncome: 16.7 },
    },
    {
      name: 'a loan at 24% a year',
      purchase: {
        kind: 'loan',
        amount: 24000,
        date: '2026-12-10',
        months: 12,
        annualRate: 24,
      },
      verdict: 'tight',
      reasons: ['low_savings'],
      cost: {
        upfront: 0,
        monthly: 2269.43,
        months: 12,
        total: 27233.16,
        interest: 3233.16,
      },
      after: { minBalance: 25000, savingsRate: 9.1, debtToIncome: 17.6 },
    },
    {
      name: 'MSI that push the debt load over 35%',
      base: {
        monthlyIncome: 20000,
        monthlyExpenses: 12000,
        monthlyDebtPayments: 6000,
        liquidBalance: 100000,
        essentialMonthlySpend: null,
        currency: 'MXN',
      },
      purchase: { kind: 'msi', amount: 24000, date: '2026-12-07', months: 12 },
      verdict: 'risky',
      reasons: ['high_debt_load'],
      cost: {
        upfront: 0,
        monthly: 2000,
        months: 12,
        total: 24000,
        interest: 0,
      },
      after: { minBalance: 108000, savingsRate: 30, debtToIncome: 40 },
    },
    {
      name: 'zero income',
      base: {
        monthlyIncome: 0,
        monthlyExpenses: 5000,
        monthlyDebtPayments: 0,
        liquidBalance: 100000,
        currency: 'MXN',
      },
      purchase: { kind: 'one_off', amount: 1000, date: '2027-02-01' },
      verdict: 'tight',
      reasons: ['no_income'],
      cost: {
        upfront: 1000,
        monthly: 0,
        months: null,
        total: 1000,
        interest: 0,
      },
      after: { minBalance: 39000, savingsRate: null, debtToIncome: null },
    },
  ];
  for (const c of cases) {
    it(c.name, () => {
      const result = affordability({
        today,
        baseline: c.base ?? baseline,
        purchase: c.purchase,
      });
      assert.equal(result.verdict, c.verdict);
      assert.deepEqual(result.reasons, c.reasons);
      assert.deepEqual(result.cost, c.cost);
      assert.equal(result.after.minBalance, c.after.minBalance);
      assert.equal(result.after.savingsRate, c.after.savingsRate);
      assert.equal(result.after.debtToIncome, c.after.debtToIncome);
      assert.equal(
        result.after.firstNegativeMonth,
        c.after.firstNegativeMonth ?? null,
      );
      assert.equal(result.before.health, null);
      assert.equal(result.projection.length, 12);
    });
  }

  it('projects 12 months from today, with scheduled outflows', () => {
    const result = affordability({
      today,
      baseline,
      scheduled: [
        { date: '2027-03-01', amount: 20000 },
        { date: null, amount: 99999 },
        { date: '2026-10-01', amount: 1000 }, // overdue: this month
        { date: '2028-01-01', amount: 5000 }, // past the window
      ],
      purchase: { kind: 'msi', amount: 6000, date: '2026-12-07', months: 3 },
    });
    assert.deepEqual(result.projection.slice(0, 5), [
      { month: '2026-12', before: 24000, after: 24000 },
      { month: '2027-01', before: 29000, after: 27000 },
      { month: '2027-02', before: 34000, after: 30000 },
      { month: '2027-03', before: 19000, after: 13000 },
      { month: '2027-04', before: 24000, after: 18000 },
    ]);
    assert.equal(result.projection[11]!.month, '2027-11');
    assert.equal(result.before.minBalance, 19000);
    assert.equal(result.after.minBalance, 13000);
    assert.equal(result.verdict, 'risky'); // 13000 < 15000 of essentials
    assert.equal(result.before.runwayMonths, 1.3);
    assert.equal(result.after.runwayMonths, 1.2); // 20000 / (15000 + 2000)
  });

  it('compares health before and after, and flags a drop in level', () => {
    const healthInput: FinancialHealthInput = {
      monthlyIncome: 30000,
      monthlyExpenses: 25000,
      monthlyDebtPayments: 3000,
      liquidBalance: 20000,
      essentialMonthlySpend: 15000,
      cardUsedPct: null,
      overdue: { count: 0, amount: 0, maxDaysLate: 0 },
      budgetAdherence: null,
      projectedMinBalance: 8000,
      bufferAmount: 5000,
      monthsOfData: 6,
      currency: 'MXN',
    };
    const result = affordability({
      today,
      baseline,
      healthInput,
      purchase: { kind: 'one_off', amount: 9000, date: '2026-12-15' },
    });
    assert.ok(result.before.health && result.after.health);
    assert.ok(result.after.health.score < result.before.health.score);
    assert.equal(result.before.health.level, 'solid');
    assert.equal(result.after.health.level, 'fragile'); // projection −1000 caps it
    assert.ok(result.reasons.includes('health_drops'));
    assert.equal(result.verdict, 'risky');
  });
});
