import { strict as assert } from 'node:assert';
import { describe, it } from 'node:test';

import { maskAnalyticsView, type AnalyticsView } from '../analytics/view';
import { MASKED_AMOUNT } from '../finance/mask';
import { maskGoalsView, type GoalsScreenView } from '../goals/view';
import { maskResultView, type ResultView } from '../simulator/view';
import type { ApiBudget } from './types';
import {
  maskBudgetCard,
  maskBudgetsView,
  type BudgetCardView,
  type BudgetsView,
} from './view';

const m = MASKED_AMOUNT;

describe('maskBudgetsView', () => {
  it('masks a month with a budget, keeping percents and the budget', () => {
    const budget = { id: 'b' } as ApiBudget;
    const view = {
      month: { label: 'diciembre 2026' },
      budget: {
        id: 'b',
        budget,
        totals: {
          budgeted: '$10,000.00',
          spent: '$4,000.00',
          remaining: '$6,000.00',
          over: false,
          percent: 40,
          status: 'ok',
          explicitTotal: false,
          capsSum: '$10,000.00',
        },
        caps: [
          {
            categoryId: 'c',
            name: 'Comida',
            budgetedValue: 3000,
            budgeted: '$3,000.00',
            spent: '$2,900.00',
            remaining: '$100.00',
            percent: 97,
          },
        ],
        alerts: [
          {
            categoryId: 'c',
            status: 'warning',
            text: 'Comida: quedan $100.00',
          },
        ],
        uncategorized: '$50.00',
        uncapped: null,
      },
      empty: null,
    } as unknown as BudgetsView;
    const masked = maskBudgetsView(view);
    const b = masked.budget!;
    assert.equal(b.budget, budget);
    assert.equal(b.totals.spent, m);
    assert.equal(b.totals.capsSum, m);
    assert.equal(b.totals.percent, 40);
    assert.equal(b.caps[0]!.spent, m);
    assert.equal(b.caps[0]!.budgetedValue, 3000);
    assert.equal(b.alerts[0]!.text, `Comida: quedan ${m}`);
    assert.equal(b.uncategorized, m);
    assert.equal(b.uncapped, null);
    assert.equal(masked.month.label, 'diciembre 2026');
  });

  it('masks the suggested caps of a month without one', () => {
    const view = {
      budget: null,
      empty: {
        template: null,
        suggestions: [
          {
            categoryId: 'c',
            average: 2500,
            cap: 3000,
            averageLabel: '$2,500.00',
            capLabel: '$3,000.00',
          },
        ],
        suggestionsTotal: '$3,000.00',
        suggestionMonths: 3,
      },
    } as unknown as BudgetsView;
    const empty = maskBudgetsView(view).empty!;
    assert.equal(empty.suggestions[0]!.capLabel, m);
    assert.equal(empty.suggestions[0]!.cap, 3000);
    assert.equal(empty.suggestionsTotal, m);
  });

  it("masks the dashboard's budget card", () => {
    const card = {
      monthLabel: 'diciembre',
      spent: '$1.00',
      budgeted: '$2.00',
      remaining: '$1.00',
      over: false,
      percent: 50,
      status: 'ok',
    } as BudgetCardView;
    assert.deepEqual(maskBudgetCard(card), {
      ...card,
      spent: m,
      budgeted: m,
      remaining: m,
    });
  });
});

describe('maskGoalsView', () => {
  it('masks cards, totals and the detail but not what fills inputs', () => {
    const card = {
      id: 'g',
      name: 'Viaje',
      saved: '$2,000.00',
      target: '$10,000.00',
      remaining: '$8,000.00',
      percent: 20,
      dueLabel: '1 jun 2027',
      projectionLabel: 'A este ritmo, en abril',
    };
    const view = {
      cards: [card],
      summary: {
        saved: '$2,000.00',
        target: '$10,000.00',
        averageProgress: '20%',
        recommendedMonthly: '$1,333.00',
        count: 1,
      },
      detail: {
        card,
        contributions: [
          { id: 'c', amount: '$500.00', dateLabel: '1 nov', linked: false },
        ],
        projection: {
          status: 'onTrack',
          headline: 'Ahorrando $500.00 al mes llegas en abril',
          detail: null,
        },
        monthlyText: '500',
        averageMonthly: '$500.00',
        needed: { amount: 1333, text: '1333', label: '$1,333.00 al mes' },
        twelveMonths: '$667.00',
      },
    } as unknown as GoalsScreenView;
    const masked = maskGoalsView(view);
    assert.equal(masked.cards[0]!.saved, m);
    assert.equal(masked.cards[0]!.percent, 20);
    assert.equal(masked.cards[0]!.dueLabel, '1 jun 2027');
    assert.equal(masked.summary!.recommendedMonthly, m);
    assert.equal(masked.summary!.averageProgress, '20%');
    const d = masked.detail!;
    assert.equal(d.card.target, m);
    assert.equal(d.contributions[0]!.amount, m);
    assert.equal(
      d.projection.headline,
      `Ahorrando ${m} al mes llegas en abril`,
    );
    assert.equal(d.averageMonthly, m);
    assert.equal(d.twelveMonths, m);
    assert.equal(d.needed!.label, `${m} al mes`);
    assert.equal(d.needed!.text, '1333');
    assert.equal(d.monthlyText, '500');
  });
});

describe('maskResultView', () => {
  it("masks the simulator's figures and keeps its months", () => {
    const view = {
      endBaseline: '$10,000.00',
      endScenario: '$12,000.00',
      difference: '+$2,000.00',
      tone: 'up',
      baselineNegative: 'Nunca',
      scenarioNegative: 'Nunca',
      scenarioWarning: false,
      baselineNet: '+$100.00',
      scenarioNet: '+$300.00',
      scenarioIncome: '$20,000.00',
      scenarioExpenses: '$19,700.00',
      endMonth: 'dic 27',
    } as ResultView;
    assert.deepEqual(maskResultView(view), {
      ...view,
      endBaseline: m,
      endScenario: m,
      difference: m,
      baselineNet: m,
      scenarioNet: m,
      scenarioIncome: m,
      scenarioExpenses: m,
    });
  });
});

describe('maskAnalyticsView', () => {
  it('masks amounts, drops the sparkline and trend, keeps shares', () => {
    const view = {
      isEmpty: false,
      month: { label: 'diciembre 2026' },
      spending: {
        amount: '$4,000.00',
        trendPercent: '12%',
        trendDown: true,
        bars: [{ heightPercent: 50, highlighted: true }],
      },
      savings: {
        percentage: 30,
        rating: 'Bien',
        caption: 'Ahorraste $1,700.00',
      },
      trend: [
        {
          label: 'dic',
          income: '$5,700.00',
          expenses: '$4,000.00',
          incomePercent: 100,
          expensePercent: 70,
        },
      ],
      categories: [
        { id: 'c', label: 'Comida', amount: '$2,000.00', percent: 50 },
      ],
      projection: [{ label: 'ene', balance: '$9,000.00', value: 9000 }],
    } as unknown as AnalyticsView;
    const masked = maskAnalyticsView(view);
    assert.deepEqual(masked.spending, {
      amount: m,
      trendPercent: null,
      trendDown: true,
      bars: [],
    });
    assert.equal(masked.savings!.percentage, 30);
    assert.equal(masked.savings!.caption, `Ahorraste ${m}`);
    assert.equal(masked.trend[0]!.income, m);
    assert.equal(masked.trend[0]!.expenses, m);
    assert.equal(masked.categories[0]!.amount, m);
    assert.equal(masked.categories[0]!.percent, 50);
    assert.equal(masked.projection[0]!.balance, m);
    assert.equal(masked.projection[0]!.label, 'ene');
  });
});
