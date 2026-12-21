import { financialHealth } from '@finnit/rules/financial-health';
import type { HealthReport } from '../../financial-health/financial-health.service';
import { FactRegistry, RefRegistry, ToolInputError } from '../facts';
import { scenarioFromHistory, withChange } from './income-scenario';
import { buildTools } from './registry';
import type { AdvisorTool, ToolContext, ToolDeps } from './tool.types';
import { ADVISOR_TOOL_NAMES } from '@finnit/rules/advisor-events';
import { SpendingPlanService } from '../../financial-health/spending-plan.service';

const baseline = {
  monthlyIncome: 20000,
  monthlyExpenses: 15000,
  monthsOfData: 6,
  currency: 'MXN',
  excludedCurrencies: ['USD'],
};

function debtRow(over: Record<string, unknown>) {
  return {
    id: 'debt-1',
    name: 'Crédito auto',
    kind: 'loan',
    loanType: 'institutional',
    lenderContactId: null,
    lenderName: null,
    installmentAmount: null,
    interestRateAnnual: 24,
    charges: [],
    recurringExpense: null,
    ...over,
  };
}

function report(): HealthReport {
  const input = {
    monthlyIncome: 20000,
    monthlyExpenses: 15000,
    monthlyDebtPayments: 3000,
    liquidBalance: 30000,
    essentialMonthlySpend: null,
    cardUsedPct: 40,
    overdue: { count: 0, amount: 0, maxDaysLate: 0 },
    budgetAdherence: null,
    projectedMinBalance: 12000,
    bufferAmount: 7500,
    monthsOfData: 6,
    currency: 'MXN',
  };
  return {
    result: financialHealth(input),
    excludedCurrencies: ['USD'],
    computedAt: new Date(),
    inputs: {
      today: '2026-12-07',
      baseline,
      liquidBalance: 30000,
      debts: [
        {
          row: debtRow({}),
          balance: 50000,
          monthlyPayment: 2000,
          monthlyRate: 0.02,
        },
        {
          row: debtRow({
            id: 'debt-2',
            name: 'Préstamo de mamá',
            loanType: 'personal',
            lenderName: 'Mamá',
            interestRateAnnual: null,
          }),
          balance: 5000,
          monthlyPayment: 1000,
          monthlyRate: 0,
        },
      ],
      monthlyDebtPayments: 3000,
      essentialMonthlySpend: null,
      cards: [{ id: 'card-1', name: 'Oro 1234', used: 4000, limit: 10000 }],
      cardUsedPct: 40,
      overdue: { count: 0, amount: 0, maxDaysLate: 0, items: [] },
      budgetAdherence: null,
      projection: {
        series: [],
        minBalance: 12000,
        minDate: '2026-12-20',
        firstNegativeDate: null,
        undated: 0,
        largestOutflows: [],
      },
      bufferAmount: 7500,
      input,
    },
  } as unknown as HealthReport;
}

function setup(over: Partial<ToolContext> = {}) {
  const prisma = {
    transaction: {
      findMany: jest.fn().mockResolvedValue([]),
      groupBy: jest.fn().mockResolvedValue([]),
    },
    user: { findUnique: jest.fn().mockResolvedValue(null) },
    category: { findMany: jest.fn().mockResolvedValue([]) },
    account: { findMany: jest.fn().mockResolvedValue([]) },
    recurringExpense: {
      findMany: jest.fn().mockResolvedValue([]),
      findFirst: jest.fn(),
    },
    recurringOccurrence: { findMany: jest.fn().mockResolvedValue([]) },
    budget: { findFirst: jest.fn().mockResolvedValue(null) },
  };
  const deps = {
    prisma,
    finance: {
      openPayments: jest.fn().mockResolvedValue([]),
      projectionFlows: jest.fn(),
    },
    health: { compute: jest.fn().mockResolvedValue(report()) },
    recurring: {},
    essentials: {
      profile: jest.fn().mockResolvedValue(null),
      saveProfile: jest.fn(),
    },
    cards: { period: jest.fn().mockResolvedValue(null) },
    budgets: { getBudgetSummary: jest.fn() },
    goals: { findMany: jest.fn().mockResolvedValue([]) },
    actions: { propose: jest.fn() },
    plans: null as unknown as SpendingPlanService,
    rates: {
      configured: jest.fn().mockReturnValue(true),
      rateOn: jest.fn().mockResolvedValue({
        kind: 'dof',
        series: 'SF60653',
        currency: 'USD',
        date: '2026-12-04',
        rate: 17.8452,
      }),
    },
  };
  deps.plans = new SpendingPlanService(prisma as never, deps.health as never);
  const memo = new Map<string, Promise<unknown>>();
  const ctx: ToolContext = {
    userId: 'u1',
    locale: 'es',
    today: '2026-12-07',
    privacyUnlocked: false,
    conversationId: 'c1',
    messageId: 'm1',
    facts: new FactRegistry(),
    refs: new RefRegistry(),
    answers: new Map(),
    signal: new AbortController().signal,
    memo<T>(key: string, load: () => Promise<T>) {
      if (!memo.has(key)) memo.set(key, load());
      return memo.get(key) as Promise<T>;
    },
    ...over,
  };
  const tools = new Map(
    buildTools(deps as unknown as ToolDeps).map((t) => [t.name, t]),
  );
  const tool = (name: string) => tools.get(name as AdvisorTool['name'])!;
  return { prisma, deps, ctx, tool, tools };
}

describe('advisor tools', () => {
  it('registers exactly the contract tool names, with flat object schemas', () => {
    const { tools } = setup();
    expect([...tools.keys()].sort()).toEqual([...ADVISOR_TOOL_NAMES].sort());
    for (const t of tools.values()) {
      expect(t.parameters).toMatchObject({ type: 'object' });
      const json = JSON.stringify(t.parameters);
      expect(json).not.toMatch(/oneOf|anyOf|\$ref|"const"/);
    }
  });

  it('get_financial_health returns the thermometer and computes once per turn', async () => {
    const { tool, ctx, deps } = setup();
    const out = await tool('get_financial_health').run(ctx, {});
    await tool('get_emergency_fund').run(ctx, {});
    expect(deps.health.compute).toHaveBeenCalledTimes(1);
    expect(out.blocks?.[0]).toMatchObject({
      id: 'b1',
      kind: 'health',
      note: {
        key: 'advisor.blocks.notes.excludedCurrencies',
        values: { currencies: 'USD' },
      },
    });
    expect(out.data.score).toMatchObject({ f: 'f1', unit: 'points' });
  });

  it('get_spending_by_category reads the primary currency and groups private movements while locked', async () => {
    const rows = [
      {
        type: 'expense',
        amount: 500,
        txnDate: new Date('2026-12-02'),
        categoryId: 'cat-food',
        isPrivate: false,
        alias: null,
      },
      {
        type: 'expense',
        amount: 300,
        txnDate: new Date('2026-12-03'),
        categoryId: 'cat-gift',
        isPrivate: true,
        alias: null,
      },
      {
        type: 'expense',
        amount: 200,
        txnDate: new Date('2026-12-04'),
        categoryId: 'cat-bar',
        isPrivate: false,
        alias: { isPrivate: false, isProtected: true },
      },
    ];
    const { tool, ctx, prisma } = setup();
    prisma.transaction.findMany.mockResolvedValue(rows);
    prisma.category.findMany.mockResolvedValue([
      {
        id: 'cat-food',
        key: null,
        name: 'Food',
        translations: [{ name: 'Comida' }],
      },
    ]);

    const out = await tool('get_spending_by_category').run(ctx, {
      period: 'this_month',
    });
    const where = prisma.transaction.findMany.mock.calls[0][0].where;
    expect(where).toMatchObject({
      userId: 'u1',
      currency: 'MXN',
      isPending: false,
      cancelledAt: null,
    });
    const names = (out.data.categories as { name: string }[]).map(
      (c) => c.name,
    );
    expect(names.sort()).toEqual(['Comida', 'private']);
    expect(JSON.stringify(out)).not.toContain('cat-gift');

    const open = setup({ privacyUnlocked: true });
    open.prisma.transaction.findMany.mockResolvedValue(rows);
    const unlocked = await open
      .tool('get_spending_by_category')
      .run(open.ctx, { period: 'this_month' });
    expect((unlocked.data.categories as unknown[]).length).toBe(3);
  });

  it('get_debts_overview never names a personal lender', async () => {
    const { tool, ctx } = setup();
    const out = await tool('get_debts_overview').run(ctx, {});
    const text = JSON.stringify(out);
    expect(text).not.toContain('mamá');
    expect(text).not.toContain('Mamá');
    expect(text).toContain('Préstamo personal 1');
    expect(out.data.personalLoansByLender).toHaveLength(1);
    expect((out.data.debts as { ref: string }[]).map((d) => d.ref)).toEqual([
      'd1',
      'd2',
    ]);
  });

  it('compare_payoff_strategies validates its input', async () => {
    const { tool, ctx } = setup();
    await expect(
      tool('compare_payoff_strategies').run(ctx, { extraMonthly: -5 }),
    ).rejects.toThrow(ToolInputError);
    const out = await tool('compare_payoff_strategies').run(ctx, {
      extraMonthly: 1000,
    });
    expect(out.blocks?.map((b) => b.kind)).toEqual(['comparison', 'line']);
  });

  it('compare_payoff_strategies: a minimum below the interest gives no interest saved and is pointed out', async () => {
    const { tool, ctx, deps } = setup();
    const r = report();
    r.inputs.debts[0]!.monthlyPayment = 500; // 50,000 at 2% = 1,000 of interest
    deps.health.compute.mockResolvedValue(r);
    const out = await tool('compare_payoff_strategies').run(ctx, {
      extraMonthly: 1000,
    });
    const data = out.data as {
      interestSaved: { avalanche: unknown; snowball: unknown };
      nonAmortizing?: string[];
    };
    expect(data.interestSaved).toEqual({ avalanche: null, snowball: null });
    expect(data.nonAmortizing).toEqual(['d1']);
    const comparison = out.blocks?.[0] as {
      rows: { key: string; before: unknown; after: unknown }[];
    };
    const saved = comparison.rows.find((row) => row.key === 'saved')!;
    expect(saved.before).toEqual(saved.after);
    expect(saved.before).toMatchObject({ kind: 'text' });
  });

  it('get_card_status hides last digits and resolves card refs', async () => {
    const { tool, ctx } = setup();
    const out = await tool('get_card_status').run(ctx, {});
    expect(JSON.stringify(out)).not.toContain('1234');
    await expect(
      tool('get_card_status').run(ctx, { cardRef: 'c7' }),
    ).rejects.toThrow(ToolInputError);
    await tool('get_card_status').run(ctx, { cardRef: 'c1' });
  });

  it('list_recurring lists the primary currency without loans, with refs', async () => {
    const { tool, ctx, prisma } = setup();
    prisma.recurringExpense.findMany.mockResolvedValue([
      {
        id: 'rec-1',
        name: 'Netflix',
        kind: 'subscription',
        amount: 300,
        frequency: 'monthly',
        interval: 1,
        essentialLevel: 'dispensable',
        nextDueDate: null,
        endDate: null,
      },
    ]);
    const out = await tool('list_recurring').run(ctx, { level: 'all' });
    expect(
      prisma.recurringExpense.findMany.mock.calls[0][0].where,
    ).toMatchObject({ currency: 'MXN', debtId: null, active: true });
    expect(out.data.expenses).toEqual([
      expect.objectContaining({
        ref: 'r1',
        name: 'Netflix',
        essentialLevel: 'dispensable',
      }),
    ]);
  });

  it('ask_user only asks catalog questions and ends the turn', async () => {
    const { tool, ctx, prisma } = setup();
    await expect(
      tool('ask_user').run(ctx, { questionId: 'favorite_color' }),
    ).rejects.toThrow(ToolInputError);
    await expect(
      tool('ask_user').run(ctx, { questionId: 'used_this_month' }),
    ).rejects.toThrow('recurringRef');
    const ref = ctx.refs.ref('r', 'rec-1');
    prisma.recurringExpense.findFirst.mockResolvedValue({ name: 'Netflix' });
    const out = await tool('ask_user').run(ctx, {
      questionId: 'used_this_month',
      recurringRef: ref,
    });
    expect(out.endsTurn).toBe(true);
    expect(out.blocks?.[0]).toMatchObject({
      kind: 'question',
      questionId: 'used_this_month',
      prompt: {
        key: 'advisor.questions.used_this_month.prompt',
        values: { name: 'Netflix' },
      },
    });
    const essentials = await tool('ask_user').run(ctx, {
      questionId: 'essentials.household',
    });
    expect(essentials.blocks?.[0]).toMatchObject({
      prompt: {
        key: 'recurring.analytics.questionnaire.questions.household.label',
      },
    });
  });

  it('get_essentials_questionnaire lists what is missing, then saves', async () => {
    const { tool, ctx, deps } = setup();
    const first = await tool('get_essentials_questionnaire').run(ctx, {});
    expect(first.data.unanswered).toHaveLength(8);
    for (const [k, v] of Object.entries({
      household: 'alone',
      dependents: 'none',
      work: 'remote',
      transport: 'car',
      health: 'none',
      entertainment: 'weekly',
      goal: 'save',
      cut: 'light',
    }))
      ctx.answers.set(`essentials.${k}`, [v]);
    deps.essentials.saveProfile.mockResolvedValue({
      classified: 4,
      aiUnavailable: false,
    });
    const done = await tool('get_essentials_questionnaire').run(ctx, {});
    expect(done.data).toMatchObject({
      complete: true,
      saved: true,
      classified: 4,
    });
    expect(deps.essentials.saveProfile).toHaveBeenCalledWith(
      'u1',
      expect.arrayContaining([{ question: 'household', answer: 'alone' }]),
    );
  });

  it('get_period_payments refuses long ranges', async () => {
    const { tool, ctx } = setup();
    await expect(
      tool('get_period_payments').run(ctx, {
        from: '2026-12-01',
        to: '2027-06-01',
      }),
    ).rejects.toThrow(ToolInputError);
    await expect(
      tool('get_period_payments').run(ctx, {
        from: '2026-12-10',
        to: '2026-12-01',
      }),
    ).rejects.toThrow(ToolInputError);
  });

  it('simulate_affordability gives a verdict and the before/after', async () => {
    const { tool, ctx } = setup();
    const out = await tool('simulate_affordability').run(ctx, {
      kind: 'msi',
      amount: 12000,
      months: 12,
    });
    expect(['comfortable', 'tight', 'risky', 'not_affordable']).toContain(
      out.data.verdict,
    );
    expect(out.blocks?.map((b) => b.kind)).toEqual(['comparison', 'line']);
    await expect(
      tool('simulate_affordability').run(ctx, { kind: 'lease', amount: 1 }),
    ).rejects.toThrow(ToolInputError);
  });

  it('app_help returns the help key and how it works', async () => {
    const { tool, ctx } = setup();
    const out = await tool('app_help').run(ctx, { topic: 'budgets' });
    expect(out.data).toMatchObject({ key: 'advisor.help.budgets' });
    expect(typeof out.data.howItWorks).toBe('string');
  });

  it('propose_action hands off to the actions service and ends the turn', async () => {
    const { tool, ctx, deps } = setup();
    deps.actions.propose.mockResolvedValue({
      id: 'b1',
      kind: 'action',
      type: 'pause_recurring',
    });
    const out = await tool('propose_action').run(ctx, {
      type: 'pause_recurring',
      recurringRef: 'r1',
    });
    expect(deps.actions.propose).toHaveBeenCalledWith(
      ctx,
      { type: 'pause_recurring', recurringRef: 'r1' },
      'MXN',
    );
    expect(out.endsTurn).toBe(true);
  });

  it('get_spending_plan extrapolates savings, everyday spending and card amounts', async () => {
    const { tool, ctx, prisma } = setup();
    prisma.user.findUnique.mockResolvedValue({ savingsTargetPct: null });
    prisma.recurringExpense.findMany.mockResolvedValue([
      {
        amount: 300,
        frequency: 'monthly',
        interval: 1,
        accountId: 'card-1',
      },
    ]);
    // 3 whole months on the card: 7,500 a month.
    prisma.transaction.groupBy.mockResolvedValue([
      { accountId: 'card-1', _sum: { amount: 22500 } },
    ]);
    const out = await tool('get_spending_plan').run(ctx, {});
    const v = (ref: unknown) => ctx.facts.all()[(ref as { f: string }).f];
    // Saves 25 % now (20,000 − 15,000): keep it, rounded down to 25 %.
    expect(v(out.data.savingsRate)).toEqual({ kind: 'percent', value: 25 });
    expect(out.data.savingsSource).toBe('keep_current');
    expect(v(out.data.monthlySavings)).toMatchObject({ amount: 5000 });
    // Fixed: 300 recurring + 3,000 debts; everyday: 20,000 − 5,000 − 3,300.
    expect(v(out.data.fixedPayments)).toMatchObject({ amount: 3300 });
    expect(v(out.data.everydayBudget)).toMatchObject({ amount: 11700 });
    const card = (out.data.cards as Record<string, unknown>[])[0]!;
    expect(card.ref).toBe('c1');
    // Capped at 30 % of the 10,000 limit.
    expect(v(card.recommendedMonthly)).toMatchObject({ amount: 3000 });
    expect(card.maxLimitedBy).toBe('30 % of the limit');
    expect(out.blocks?.map((b) => b.kind)).toEqual([
      'kpis',
      'comparison',
      'table',
    ]);

    // A rate to try wins over the suggestion, and is not saved.
    const tried = await tool('get_spending_plan').run(ctx, { savingsRate: 10 });
    expect(v(tried.data.savingsRate)).toEqual({ kind: 'percent', value: 10 });
    expect(tried.data.savingsSource).toBe('tried in this call');
    await expect(
      tool('get_spending_plan').run(ctx, { savingsRate: 95 }),
    ).rejects.toBeInstanceOf(ToolInputError);
  });

  it('get_exchange_rate gives the DOF rate and converts an amount', async () => {
    const { tool, ctx, deps } = setup();
    const out = await tool('get_exchange_rate').run(ctx, { amount: 100 });
    const v = (ref: unknown) => ctx.facts.all()[(ref as { f: string }).f];
    expect(deps.rates.rateOn).toHaveBeenCalledWith('dof', '2026-12-07');
    expect(v(out.data.rate)).toEqual({
      kind: 'number',
      value: 17.8452,
      unit: 'mxnPerUsd',
    });
    expect(v(out.data.converted)).toEqual({
      kind: 'money',
      amount: 1784.52,
      currency: 'MXN',
    });
    // The asked day had none (a weekend): the last one before it.
    expect(out.data.note).toBeDefined();

    const back = await tool('get_exchange_rate').run(ctx, {
      kind: 'fix',
      amount: 1784.52,
      direction: 'mxn_to_usd',
    });
    expect(v(back.data.converted)).toMatchObject({
      amount: 100,
      currency: 'USD',
    });
    await expect(
      tool('get_exchange_rate').run(ctx, { date: '2026-12-08' }),
    ).rejects.toBeInstanceOf(ToolInputError);

    deps.rates.rateOn.mockResolvedValue(null);
    deps.rates.configured.mockReturnValue(false);
    const none = await tool('get_exchange_rate').run(ctx, {});
    expect(none.data.unavailable).toMatch(/not set up/);
    expect(none.blocks).toBeUndefined();
  });
});

describe('set_income_scenario', () => {
  const howdy = (amount: number) => ({
    amount,
    categoryId: 'cat-salary',
    accountId: 'acc-1',
    aliasName: null,
    merchantName: 'HOWDY COM SPEI',
    description: 'Pago Howdy',
    isPrivate: false,
    alias: null,
  });

  it('swaps one income for another amount, dollars at the DOF rate, and keeps it for the conversation', async () => {
    const scenario = { value: null };
    const { tool, ctx, deps, prisma } = setup({ scenario });
    // Six months of Howdy: 15,000 a month of the 20,000 average.
    prisma.transaction.findMany.mockResolvedValue(
      Array.from({ length: 6 }, () => howdy(15000)),
    );
    const out = await tool('set_income_scenario').run(ctx, {
      source: 'Howdy',
      monthlyAmount: 1000,
      currency: 'USD',
    });
    // 20,000 − 15,000 + 1,000 × 17.8452.
    expect(deps.health.compute).toHaveBeenLastCalledWith('u1', '2026-12-07', {
      monthlyIncome: 22845.2,
    });
    expect(out.data).toMatchObject({
      active: true,
      scenario: {
        changes: [{ source: 'Howdy', monthlyAmount: 1000, currency: 'USD' }],
      },
      changes: [{ source: 'Howdy', matchedBy: 'name', movements: 6 }],
    });
    expect(scenario.value).toEqual(out.data.scenario);
    expect(out.blocks?.map((b) => b.kind)).toEqual(['comparison', 'table']);

    // Later tools read the simulation and mark their blocks.
    const call = { simulated: false };
    const health = await tool('get_financial_health').run({ ...ctx, call }, {});
    expect(call.simulated).toBe(true);
    expect(health.blocks?.[0]?.kind).toBe('health');

    const cleared = await tool('set_income_scenario').run(ctx, {
      action: 'clear',
    });
    expect(cleared.data).toMatchObject({
      active: false,
      scenario: { changes: [] },
    });
    expect(scenario.value).toBeNull();
  });

  it('simulates losing the whole income and says when a source matches nothing', async () => {
    const { tool, ctx, deps } = setup({ scenario: { value: null } });
    await tool('set_income_scenario').run(ctx, { monthlyAmount: 0 });
    expect(deps.health.compute).toHaveBeenLastCalledWith('u1', '2026-12-07', {
      monthlyIncome: 0,
    });
    const out = await tool('set_income_scenario').run(ctx, {
      source: 'Freelance',
      monthlyAmount: 5000,
    });
    expect(out.data.changes).toEqual([
      expect.objectContaining({ source: 'Freelance', matchedBy: 'none' }),
    ]);
    // A source replaces the whole-income change: 20,000 + 5,000.
    expect(deps.health.compute).toHaveBeenLastCalledWith('u1', '2026-12-07', {
      monthlyIncome: 25000,
    });
  });
});

describe('scenarioFromHistory', () => {
  const result = (changes: unknown[]) => ({
    parts: [
      {
        role: 'user',
        parts: [
          {
            type: 'tool_result',
            callId: 'tc_1',
            name: 'set_income_scenario',
            content: { scenario: { changes } },
          },
        ],
      },
    ],
  });
  const change = { source: 'Howdy', monthlyAmount: 4000, currency: 'USD' };

  it('reads the latest simulation; a cleared one ends it', () => {
    expect(scenarioFromHistory([{ parts: null }, result([change])])).toEqual({
      changes: [change],
    });
    expect(scenarioFromHistory([result([change]), result([])])).toBeNull();
    expect(scenarioFromHistory([{ parts: [] }])).toBeNull();
  });

  it('withChange replaces the same source and the whole income alone', () => {
    const one = withChange(null, change);
    expect(
      withChange(one, { ...change, source: 'howdy', monthlyAmount: 0 }).changes,
    ).toEqual([{ ...change, source: 'howdy', monthlyAmount: 0 }]);
    expect(
      withChange(one, { source: null, monthlyAmount: 0, currency: 'MXN' })
        .changes,
    ).toEqual([{ source: null, monthlyAmount: 0, currency: 'MXN' }]);
  });
});
