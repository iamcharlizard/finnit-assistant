/** The advisor's smaller rules: thresholds, runway, cash crunch, anomalies,
 * price changes, MSI vs cash, goals, recurring savings and questions. */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import {
  addDaysTo,
  addMonthsTo,
  cents,
  dayDiff,
  interpolate,
  isDay,
  monthDiff,
  round1,
} from './advisor-math';
import {
  ADVISOR_QUESTION_IDS,
  ADVISOR_QUESTIONS,
  isAdvisorQuestionId,
  isValidAnswer,
} from './advisor-questions';
import { cashCrunch } from './cash-crunch';
import { emergencyRunway } from './emergency-runway';
import {
  loadLevel,
  runwayLevel,
  savingsRating,
  utilizationLevel,
} from './financial-thresholds';
import { goalFeasibility } from './goal-feasibility';
import { compareMsiVsCash } from './msi-vs-cash';
import { priceChanges } from './price-changes';
import { isDebtExpense, recurringSavings } from './recurring-savings';
import { spendingAnomalies } from './spending-anomalies';

describe('advisor math', () => {
  it('rounds without negative zero', () => {
    assert.equal(cents(12.345), 12.35);
    assert.ok(Object.is(cents(-0.001), 0));
    assert.ok(Object.is(round1(-0.04), 0));
    assert.equal(round1(2.25), 2.3);
  });
  it('interpolates and stays flat outside the line', () => {
    const line = [
      [0, 0],
      [10, 100],
    ] as const;
    assert.deepEqual(
      [
        interpolate(-5, line),
        interpolate(5, line),
        interpolate(15, line),
        interpolate(1, []),
      ],
      [0, 50, 100, 0],
    );
  });
  it('moves months and days', () => {
    assert.equal(addMonthsTo('2026-12', 1), '2027-01');
    assert.equal(addMonthsTo('2026-01', -1), '2025-12');
    assert.equal(addMonthsTo('2026-05', -17), '2024-12');
    assert.equal(monthDiff('2026-11', '2027-02'), 3);
    assert.equal(addDaysTo('2028-02-28', 1), '2028-02-29');
    assert.equal(dayDiff('2026-12-07', '2026-12-01'), -6);
    assert.deepEqual(
      [isDay('2026-12-07'), isDay('2026-12'), isDay(null)],
      [true, false, false],
    );
  });
});

describe('financial thresholds', () => {
  const cases: [string, (n: number) => string, number, string][] = [
    ['savings', savingsRating, 20, 'excellent'],
    ['savings', savingsRating, 19.9, 'good'],
    ['savings', savingsRating, 10, 'good'],
    ['savings', savingsRating, 0, 'tight'],
    ['savings', savingsRating, -0.1, 'negative'],
    ['load', loadLevel, 20, 'low'],
    ['load', loadLevel, 35, 'moderate'],
    ['load', loadLevel, 36, 'high'],
    ['utilization', utilizationLevel, 30, 'low'],
    ['utilization', utilizationLevel, 30.1, 'moderate'],
    ['utilization', utilizationLevel, 50, 'moderate'],
    ['utilization', utilizationLevel, 89.9, 'high'],
    ['utilization', utilizationLevel, 90, 'maxed'],
    ['runway', runwayLevel, 0, 'critical'],
    ['runway', runwayLevel, 0.9, 'critical'],
    ['runway', runwayLevel, 1, 'short'],
    ['runway', runwayLevel, 2.9, 'short'],
    ['runway', runwayLevel, 3, 'fair'],
    ['runway', runwayLevel, 6, 'solid'],
  ];
  for (const [name, fn, value, expected] of cases) {
    it(`${name} ${value} → ${expected}`, () =>
      assert.equal(fn(value), expected));
  }
});

describe('emergencyRunway', () => {
  const cases: {
    name: string;
    input: Parameters<typeof emergencyRunway>[0];
    expected: ReturnType<typeof emergencyRunway>;
  }[] = [
    {
      name: 'three months of essentials',
      input: {
        liquidBalance: 45000,
        essentialMonthlySpend: 15000,
        monthlyExpenses: 20000,
      },
      expected: {
        monthlySpend: 15000,
        months: 3,
        level: 'fair',
        targets: { three: 45000, six: 90000 },
        gap: { three: 0, six: 45000 },
      },
    },
    {
      name: 'falls back to all spending',
      input: {
        liquidBalance: 45000,
        essentialMonthlySpend: null,
        monthlyExpenses: 20000,
      },
      expected: {
        monthlySpend: 20000,
        months: 2.3,
        level: 'short',
        targets: { three: 60000, six: 120000 },
        gap: { three: 15000, six: 75000 },
      },
    },
    {
      name: 'nothing to cover',
      input: {
        liquidBalance: 1000,
        essentialMonthlySpend: 0,
        monthlyExpenses: 0,
      },
      expected: {
        monthlySpend: 0,
        months: null,
        level: null,
        targets: { three: 0, six: 0 },
        gap: { three: 0, six: 0 },
      },
    },
    {
      name: 'a negative balance counts as nothing',
      input: {
        liquidBalance: -500,
        essentialMonthlySpend: 1000.333,
        monthlyExpenses: 0,
      },
      expected: {
        monthlySpend: 1000.33,
        months: 0,
        level: 'critical',
        targets: { three: 3001, six: 6002 },
        gap: { three: 3001, six: 6002 },
      },
    },
  ];
  for (const c of cases) {
    it(c.name, () => assert.deepEqual(emergencyRunway(c.input), c.expected));
  }
});

describe('cashCrunch', () => {
  it('walks the days, ignores undated items and finds the low point', () => {
    const result = cashCrunch({
      today: '2026-12-07',
      days: 5,
      startBalance: 1000,
      outflows: [
        { date: '2026-12-08', amount: 600, label: 'Rent' },
        { date: null, amount: 999 },
        { date: '2026-12-10', amount: -700 },
        { date: '2026-12-01', amount: 100 },
        { date: '2027-01-01', amount: 5000 },
      ],
      inflows: [
        { date: '2026-12-09', amount: 200 },
        { date: undefined, amount: 50 },
      ],
    });
    assert.deepEqual(
      result.series.map((d) => [d.date, d.inflow, d.outflow, d.balance]),
      [
        ['2026-12-07', 0, 100, 900],
        ['2026-12-08', 0, 600, 300],
        ['2026-12-09', 200, 0, 500],
        ['2026-12-10', 0, 700, -200],
        ['2026-12-11', 0, 0, -200],
      ],
    );
    assert.equal(result.minBalance, -200);
    assert.equal(result.minDate, '2026-12-10');
    assert.equal(result.firstNegativeDate, '2026-12-10');
    assert.equal(result.undated, 2);
    assert.deepEqual(result.largestOutflows, [
      { date: '2026-12-10', amount: 700 },
      { date: '2026-12-08', amount: 600, label: 'Rent' },
      { date: '2026-12-07', amount: 100 },
    ]);
  });

  it('with no days keeps the start balance', () => {
    const result = cashCrunch({
      today: '2026-12-07',
      days: 0,
      startBalance: 10.005,
      outflows: [],
      inflows: [],
    });
    assert.deepEqual(result.series, []);
    assert.equal(result.minBalance, 10.01);
    assert.equal(result.minDate, '2026-12-07');
    assert.equal(result.firstNegativeDate, null);
  });

  it('rounds the running balance to cents', () => {
    const result = cashCrunch({
      today: '2026-12-07',
      days: 2,
      startBalance: 0.1,
      outflows: [],
      inflows: [{ date: '2026-12-08', amount: 0.2 }],
    });
    assert.deepEqual(
      result.series.map((d) => d.balance),
      [0.1, 0.3],
    );
  });
});

describe('spendingAnomalies', () => {
  const categories = [
    { key: 'B', current: 1100, previous: [1000, 1000, 1000] },
    { key: 'E', current: 2000, previous: [1000] },
    { key: 'A', current: 1500, previous: [1000, 1000, 1100, 900] },
    { key: 'F', current: 1400, previous: [1000, 500, 1500] },
    { key: 'D', current: 300, previous: [0, 0, 0] },
    { key: 'C', current: 500, previous: [1000, 1000, 1000] },
  ];

  it('flags spikes, drops and new spending; flagged first', () => {
    const rows = spendingAnomalies(categories);
    assert.deepEqual(
      rows.map((r) => [r.key, r.flag, r.changePct, r.zScore, r.enoughHistory]),
      [
        ['A', 'spike', 50, 7.07, true],
        ['C', 'drop', -50, null, true],
        ['D', 'new', null, null, true],
        ['B', null, 10, null, true],
        ['E', null, 100, null, false],
        ['F', null, 40, 0.98, true], // up 40% but within the usual swing
      ],
    );
    const a = rows[0]!;
    assert.deepEqual([a.average, a.stdDev, a.difference], [1000, 70.71, 500]);
  });

  it('respects the options', () => {
    const rows = spendingAnomalies(categories, {
      minAmount: 600,
      minMonths: 1,
      percentThreshold: 90,
    });
    assert.deepEqual(
      rows.filter((r) => r.flag).map((r) => [r.key, r.flag]),
      [['E', 'spike']],
    );
  });

  it('handles no categories and no history', () => {
    assert.deepEqual(spendingAnomalies([]), []);
    const [row] = spendingAnomalies([{ key: 'x', current: 10, previous: [] }], {
      minMonths: 0,
    });
    assert.deepEqual([row!.average, row!.flag], [0, 'new']);
  });
});

describe('priceChanges', () => {
  it('finds the latest change of each expense', () => {
    const changes = priceChanges([
      {
        id: 'netflix',
        occurrences: [
          { date: '2026-04-05', amount: 219 },
          { date: '2026-01-05', amount: 199 },
          { date: '2026-03-05', amount: 219 },
          { date: '2026-02-05', amount: 199 },
        ],
      },
      {
        id: 'spotify',
        occurrences: [
          { date: '2026-01-01', amount: 115 },
          { date: '2026-02-01', amount: 115 },
        ],
      },
      {
        id: 'gym',
        occurrences: [
          { date: '2026-01-01', amount: 600 },
          { date: '2026-02-01', amount: 500 },
        ],
      },
      { id: 'single', occurrences: [{ date: '2026-01-01', amount: 100 }] },
      {
        id: 'tiny',
        occurrences: [
          { date: '2026-01-01', amount: 1000 },
          { date: '2026-02-01', amount: 1005 },
        ],
      },
      {
        id: 'steps',
        occurrences: [
          { date: '2026-01-01', amount: 100 },
          { date: '2026-02-01', amount: 120 },
          { date: '2026-02-15', amount: 0 },
          { date: '2026-03-01', amount: 150 },
          { date: '2026-04-01', amount: 150 },
        ],
      },
    ]);
    assert.deepEqual(
      changes.map((c) => [
        c.id,
        c.from,
        c.to,
        c.difference,
        c.changePct,
        c.direction,
        c.since,
        c.lastAtOldPrice,
        c.totalChangePct,
      ]),
      [
        ['steps', 120, 150, 30, 25, 'up', '2026-03-01', '2026-02-01', 50],
        ['netflix', 199, 219, 20, 10.1, 'up', '2026-03-05', '2026-02-05', 10.1],
        [
          'gym',
          600,
          500,
          -100,
          -16.7,
          'down',
          '2026-02-01',
          '2026-01-01',
          -16.7,
        ],
      ],
    );
  });

  it('includes small changes below a lower threshold', () => {
    const [change] = priceChanges(
      [
        {
          id: 'tiny',
          occurrences: [
            { date: '2026-01-01', amount: 1000 },
            { date: '2026-02-01', amount: 1005 },
          ],
        },
      ],
      { minChangePct: 0.1 },
    );
    assert.equal(change!.changePct, 0.5);
  });

  it('returns nothing without items', () =>
    assert.deepEqual(priceChanges([]), []));
});

describe('compareMsiVsCash', () => {
  const cases: {
    name: string;
    input: Parameters<typeof compareMsiVsCash>[0];
    expected: Partial<ReturnType<typeof compareMsiVsCash>>;
  }[] = [
    {
      name: 'a cash discount wins without yield',
      input: { price: 12000, months: 12, cashDiscountPct: 5 },
      expected: {
        cashTotal: 11400,
        msiTotal: 12000,
        monthlyInstallment: 1000,
        cashSaving: 600,
        yieldEarned: 0,
        msiNetCost: 12000,
        installmentSharePct: null,
        revolvingInterestMonth: null,
        recommendation: 'cash',
        notes: ['cash_discount_wins'],
      },
    },
    {
      name: 'the yield of the kept money beats no discount',
      input: { price: 12000, months: 12, savingsYieldPct: 10 },
      expected: {
        yieldEarned: 650,
        msiNetCost: 11350,
        recommendation: 'msi',
        notes: ['msi_wins', 'no_cash_discount'],
      },
    },
    {
      name: 'the same cost either way, a heavy installment and the card rate',
      input: { price: 12000, months: 12, monthlyIncome: 8000, annualRate: 60 },
      expected: {
        installmentSharePct: 12.5,
        revolvingInterestMonth: 696,
        recommendation: 'either',
        notes: [
          'same_cost',
          'no_cash_discount',
          'installment_heavy',
          'card_rate_risk',
        ],
      },
    },
    {
      name: 'zero months count as one and odd prices round to cents',
      input: { price: 1000.005, months: 0, cashDiscountPct: 150 },
      expected: {
        cashTotal: 0,
        monthlyInstallment: 1000.01,
        msiTotal: 1000.01,
        recommendation: 'cash',
      },
    },
  ];
  for (const c of cases) {
    it(c.name, () => {
      const result = compareMsiVsCash(c.input);
      for (const [key, value] of Object.entries(c.expected)) {
        assert.deepEqual(result[key as keyof typeof result], value, key);
      }
    });
  }
});

describe('goalFeasibility', () => {
  const today = '2026-12-07';
  const cases: {
    name: string;
    input: Omit<Parameters<typeof goalFeasibility>[0], 'today'>;
    expected: ReturnType<typeof goalFeasibility>;
  }[] = [
    {
      name: 'reached',
      input: { target: 1000, saved: 1200, dueDate: null, monthlySurplus: 500 },
      expected: {
        remaining: 0,
        pace: 500,
        monthsAtPace: 0,
        projectedMonth: '2026-12',
        monthsLeft: null,
        neededMonthly: null,
        feasible: true,
        status: 'reached',
      },
    },
    {
      name: 'overdue',
      input: {
        target: 1000,
        saved: 0,
        dueDate: '2026-11-30',
        monthlySurplus: 0,
      },
      expected: {
        remaining: 1000,
        pace: 0,
        monthsAtPace: null,
        projectedMonth: null,
        monthsLeft: 0,
        neededMonthly: null,
        feasible: false,
        status: 'overdue',
      },
    },
    {
      name: 'on track with the planned contribution',
      input: {
        target: 12000,
        saved: 0,
        dueDate: '2027-12-07',
        monthlyContribution: 1000,
        monthlySurplus: 0,
      },
      expected: {
        remaining: 12000,
        pace: 1000,
        monthsAtPace: 12,
        projectedMonth: '2027-11',
        monthsLeft: 12,
        neededMonthly: 1000,
        feasible: true,
        status: 'on_track',
      },
    },
    {
      name: 'a stretch: the contribution falls short, the surplus covers it',
      input: {
        target: 12000,
        saved: 0,
        dueDate: '2027-12-07',
        monthlyContribution: 500,
        monthlySurplus: 2000,
      },
      expected: {
        remaining: 12000,
        pace: 500,
        monthsAtPace: 24,
        projectedMonth: '2028-11',
        monthsLeft: 12,
        neededMonthly: 1000,
        feasible: true,
        status: 'stretch',
      },
    },
    {
      name: 'off track',
      input: {
        target: 12000,
        saved: 0,
        dueDate: '2027-12-07',
        monthlySurplus: 800,
      },
      expected: {
        remaining: 12000,
        pace: 800,
        monthsAtPace: 15,
        projectedMonth: '2028-02',
        monthsLeft: 12,
        neededMonthly: 1000,
        feasible: false,
        status: 'off_track',
      },
    },
    {
      name: 'no date and no pace',
      input: { target: 5000, saved: 1000, dueDate: null, monthlySurplus: -300 },
      expected: {
        remaining: 4000,
        pace: 0,
        monthsAtPace: null,
        projectedMonth: null,
        monthsLeft: null,
        neededMonthly: null,
        feasible: null,
        status: 'no_pace',
      },
    },
    {
      name: 'no date, only the surplus',
      input: { target: 5000, saved: 1000, dueDate: null, monthlySurplus: 1000 },
      expected: {
        remaining: 4000,
        pace: 1000,
        monthsAtPace: 4,
        projectedMonth: '2027-03',
        monthsLeft: null,
        neededMonthly: null,
        feasible: true,
        status: 'stretch',
      },
    },
    {
      name: 'no date, a contribution',
      input: {
        target: 1000,
        saved: 0,
        dueDate: null,
        monthlyContribution: 333.333,
        monthlySurplus: 0,
      },
      expected: {
        remaining: 1000,
        pace: 333.33,
        monthsAtPace: 4,
        projectedMonth: '2027-03',
        monthsLeft: null,
        neededMonthly: null,
        feasible: true,
        status: 'on_track',
      },
    },
  ];
  for (const c of cases) {
    it(c.name, () =>
      assert.deepEqual(goalFeasibility({ today, ...c.input }), c.expected),
    );
  }

  const monthCases: [string, number][] = [
    ['2027-03-05', 3],
    ['2027-03-07', 3],
    ['2027-03-10', 4],
    ['2026-12-07', 1],
    ['2026-12-31', 1],
  ];
  for (const [dueDate, months] of monthCases) {
    it(`counts ${months} contributions until ${dueDate}`, () => {
      const result = goalFeasibility({
        today,
        target: 900,
        saved: 0,
        dueDate,
        monthlySurplus: 0,
      });
      assert.equal(result.monthsLeft, months);
      assert.equal(result.neededMonthly, cents(900 / months));
    });
  }
});

describe('recurringSavings', () => {
  const expenses = [
    {
      kind: 'subscription',
      monthlyCost: 219,
      essentialLevel: 'dispensable' as const,
    },
    {
      kind: 'service',
      monthlyCost: 10000,
      essentialLevel: 'essential' as const,
    },
    {
      kind: 'subscription',
      monthlyCost: 600,
      essentialLevel: 'reducible' as const,
    },
    { kind: 'loan', monthlyCost: 3000, essentialLevel: 'essential' as const },
    { kind: 'subscription', debtId: 'd1', monthlyCost: 500 },
    { kind: 'subscription', monthlyCost: 100, essentialLevel: null },
    {
      kind: 'subscription',
      monthlyCost: 500,
      essentialLevel: 'dispensable' as const,
      active: false,
    },
  ];

  it('totals by level and what cutting would save', () => {
    const result = recurringSavings(expenses);
    assert.deepEqual(result.levels, {
      essential: { monthly: 10000, yearly: 120000, count: 1, percent: 92 },
      reducible: { monthly: 600, yearly: 7200, count: 1, percent: 6 },
      dispensable: { monthly: 219, yearly: 2628, count: 1, percent: 2 },
    });
    assert.deepEqual(result.analyzed, {
      monthly: 10819,
      yearly: 129828,
      count: 3,
    });
    assert.equal(result.pending, 1);
    assert.deepEqual(result.savings, {
      dispensable: { monthly: 219, yearly: 2628 },
      reducible: { monthly: 300, yearly: 3600 },
      total: { monthly: 519, yearly: 6228 },
    });
  });

  it('takes the reducible share and clamps it', () => {
    assert.equal(
      recurringSavings(expenses, { reducibleShare: 1 }).savings.reducible
        .monthly,
      600,
    );
    assert.equal(
      recurringSavings(expenses, { reducibleShare: 3 }).savings.reducible
        .monthly,
      600,
    );
    assert.equal(
      recurringSavings(expenses, { reducibleShare: -1 }).savings.reducible
        .monthly,
      0,
    );
  });

  it('is all zeros without expenses', () => {
    const result = recurringSavings([]);
    assert.deepEqual(result.levels.essential, {
      monthly: 0,
      yearly: 0,
      count: 0,
      percent: 0,
    });
    assert.deepEqual(result.savings.total, { monthly: 0, yearly: 0 });
    assert.equal(result.pending, 0);
  });

  it('tells debts apart', () => {
    assert.deepEqual(
      [
        isDebtExpense({ kind: 'loan' }),
        isDebtExpense({ kind: 'installment' }),
        isDebtExpense({ kind: 'subscription', debtId: 'x' }),
        isDebtExpense({ kind: 'subscription', debtId: null }),
      ],
      [true, true, true, false],
    );
  });
});

describe('advisor questions', () => {
  it('lists the catalog', () => {
    assert.deepEqual(ADVISOR_QUESTION_IDS, [
      'used_this_month',
      'shared',
      'cheaper_plan',
      'keep_priority',
      'purchase_kind',
      'purchase_need',
    ]);
    assert.deepEqual(ADVISOR_QUESTIONS.used_this_month.options, [
      'yes',
      'rarely',
      'no',
    ]);
    assert.equal(isAdvisorQuestionId('toString'), false);
  });

  const cases: [string, string[], boolean][] = [
    ['used_this_month', ['rarely'], true],
    ['shared', ['yes'], true],
    ['cheaper_plan', ['unknown'], true],
    ['keep_priority', ['low'], true],
    ['purchase_kind', ['msi'], true],
    ['purchase_need', ['want'], true],
    ['used_this_month', ['maybe'], false],
    ['used_this_month', [], false],
    ['used_this_month', ['yes', 'no'], false],
    ['purchase_kind', ['loan', 'loan'], false],
    ['unknown_question', ['yes'], false],
    ['__proto__', ['yes'], false],
  ];
  for (const [id, options, valid] of cases) {
    it(`${id} ${JSON.stringify(options)} → ${valid}`, () =>
      assert.equal(isValidAnswer(id, options), valid));
  }
});
