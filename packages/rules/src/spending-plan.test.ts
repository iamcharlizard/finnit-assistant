import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import type { FinancialHealthInput } from './financial-health';
import {
  spendingPlan,
  suggestedSavingsRate,
  type SpendingPlanInput,
} from './spending-plan';

const health: FinancialHealthInput = {
  monthlyIncome: 100_000,
  monthlyExpenses: 95_000,
  monthlyDebtPayments: 10_000,
  liquidBalance: 60_000,
  essentialMonthlySpend: 40_000,
  cardUsedPct: 58,
  overdue: { count: 0, amount: 0, maxDaysLate: 0 },
  budgetAdherence: null,
  projectedMinBalance: 30_000,
  bufferAmount: 20_000,
  monthsOfData: 6,
  currency: 'MXN',
};

const base: SpendingPlanInput = {
  monthlyIncome: 100_000,
  monthlyExpenses: 95_000,
  recurringMonthly: 20_000,
  monthlyDebtPayments: 10_000,
  liquidBalance: 60_000,
  essentialMonthlySpend: 40_000,
  cards: [
    // 5,000 of fixed payments on it, 45,000 of everyday spending.
    { id: 'explora', limit: 77_000, fixedMonthly: 5_000, monthlySpend: 50_000 },
    // Only everyday spending: 15,000.
    { id: 'oro', limit: null, fixedMonthly: 0, monthlySpend: 15_000 },
  ],
  savingsTargetPct: null,
  healthInput: health,
};

describe('suggestedSavingsRate', () => {
  const rate = (expenses: number, fixed = 0, target: number | null = null) =>
    suggestedSavingsRate({
      monthlyIncome: 100,
      monthlyExpenses: expenses,
      fixed,
      savingsTargetPct: target,
    });

  it('goes one step up from what the user saves, between 10 % and 20 %', () => {
    assert.deepEqual(
      [rate(95), rate(120), rate(88), rate(83)].map((r) => [r.rate, r.source]),
      [
        [10, 'step_up'],
        [10, 'step_up'],
        [15, 'step_up'],
        [20, 'step_up'],
      ],
    );
  });

  it('keeps a higher habit, up to 50 %', () => {
    assert.deepEqual(rate(66), {
      rate: 30,
      source: 'keep_current',
      maxRate: 100,
    });
    assert.equal(rate(20).rate, 50);
  });

  it("never asks for more than the fixed payments leave, and keeps the user's own target", () => {
    assert.deepEqual(rate(97, 93), {
      rate: 5,
      source: 'fixed_costs_limit',
      maxRate: 7,
    });
    assert.deepEqual(rate(95, 0, 25), {
      rate: 25,
      source: 'user_target',
      maxRate: 100,
    });
  });
});

describe('spendingPlan', () => {
  it('splits income into savings, fixed payments and everyday spending', () => {
    const plan = spendingPlan(base);
    assert.equal(plan.feasible, true);
    assert.equal(plan.savingsRate, 10);
    assert.equal(plan.savingsSource, 'step_up');
    assert.equal(plan.currentSavingsRate, 5);
    assert.equal(plan.savings, 10_000);
    assert.equal(plan.fixed, 30_000);
    assert.equal(plan.everyday, 60_000);
    assert.equal(plan.currentEveryday, 65_000);
    assert.equal(plan.cutNeeded, 5_000);
    assert.equal(plan.maxSavingsRate, 70);
  });

  it('gives each card its share of everyday spending, held under 30 % of its limit', () => {
    const [explora, oro] = spendingPlan(base).cards;
    // 45,000 of 65,000 everyday spending was on the Explora.
    assert.equal(explora!.variableShare, 0.692);
    assert.equal(explora!.planned, 46_538.46);
    assert.equal(explora!.utilizationCap, 23_100);
    assert.equal(explora!.recommended, 23_100);
    assert.equal(explora!.ifAllOnCard, 65_000);
    assert.equal(explora!.maxMonthly, 23_100);
    assert.equal(explora!.limitedBy, 'utilization');
    // Without a limit, only the budget holds it.
    assert.equal(oro!.planned, 13_846.15);
    assert.equal(oro!.recommended, 13_846.15);
    assert.equal(oro!.maxMonthly, 60_000);
    assert.equal(oro!.limitedBy, 'budget');
  });

  it('measures the emergency fund and the health if the plan is followed', () => {
    const plan = spendingPlan(base);
    assert.deepEqual(plan.emergency, {
      months: 1.5,
      gap: 60_000,
      monthsToTarget: 6,
    });
    assert.ok(plan.health.now && plan.health.ifFollowed);
    assert.ok(plan.health.ifFollowed.score > plan.health.now.score);
  });

  it("is not feasible when the user's target and fixed payments exceed income", () => {
    const plan = spendingPlan({ ...base, savingsTargetPct: 80 });
    assert.equal(plan.feasible, false);
    assert.equal(plan.everyday, 0);
    assert.equal(plan.cutNeeded, 65_000);
    assert.equal(plan.health.ifFollowed, null);
  });

  it('without income there is no plan', () => {
    const plan = spendingPlan({ ...base, monthlyIncome: 0, healthInput: null });
    assert.equal(plan.feasible, false);
    assert.equal(plan.currentSavingsRate, null);
    assert.equal(plan.savings, 0);
    assert.equal(plan.emergency.monthsToTarget, null);
  });
});
