import { NotFoundError } from '../../common/exceptions/graphql-error.exception';
import { FinanceInputsService } from './finance-inputs.service';
import {
  FinancialHealthService,
  HEALTH_PROJECTION_DAYS,
} from './financial-health.service';

const baseline = {
  monthlyIncome: 30000,
  monthlyExpenses: 24000,
  monthsOfData: 6,
  currency: 'MXN',
  excludedCurrencies: ['USD'],
};

function financeMock() {
  return {
    baseline: jest.fn().mockResolvedValue(baseline),
    liquidBalance: jest.fn().mockResolvedValue(20000),
    openDebts: jest.fn().mockResolvedValue([
      {
        row: { id: 'd1' },
        balance: 40000,
        monthlyPayment: 3000,
        monthlyRate: 0.02,
      },
      {
        row: { id: 'd2' },
        balance: 5000,
        monthlyPayment: 1000,
        monthlyRate: 0,
      },
    ]),
    cardUsage: jest.fn().mockResolvedValue([
      { id: 'c1', name: 'A', used: 3000, limit: 10000 },
      { id: 'c2', name: 'B', used: 5000, limit: null },
    ]),
    overdue: jest.fn().mockResolvedValue({
      count: 1,
      amount: 800,
      maxDaysLate: 12,
      items: [{ date: '2026-11-25', amount: 800 }],
    }),
    budgetAdherence: jest.fn().mockResolvedValue(0.75),
    essentialMonthlySpend: jest.fn().mockResolvedValue(14000),
    projectionFlows: jest.fn().mockResolvedValue({
      outflows: [{ date: '2026-12-15', amount: 25000 }],
      inflows: [{ date: '2026-12-30', amount: 15000 }],
    }),
  };
}

describe('FinancialHealthService', () => {
  it('assembles the inputs in the primary currency', async () => {
    const finance = financeMock();
    const service = new FinancialHealthService(
      finance as unknown as FinanceInputsService,
    );
    const report = await service.compute('u1', '2026-12-07');
    const { input } = report.inputs;

    expect(finance.liquidBalance).toHaveBeenCalledWith('u1', 'MXN');
    expect(finance.cardUsage).toHaveBeenCalledWith('u1', 'MXN');
    expect(finance.overdue).toHaveBeenCalledWith('u1', 'MXN', '2026-12-07');
    expect(finance.essentialMonthlySpend).toHaveBeenCalledWith(
      'u1',
      'MXN',
      4000,
    );
    expect(finance.projectionFlows.mock.calls[0][3]).toBe(
      HEALTH_PROJECTION_DAYS,
    );
    expect(input).toMatchObject({
      monthlyIncome: 30000,
      monthlyExpenses: 24000,
      monthlyDebtPayments: 4000,
      liquidBalance: 20000,
      essentialMonthlySpend: 14000,
      // Only cards with a limit: 3,000 of 10,000.
      cardUsedPct: 30,
      overdue: { count: 1, amount: 800, maxDaysLate: 12 },
      budgetAdherence: 0.75,
      // 20,000 − 25,000 on the 15th.
      projectedMinBalance: -5000,
      // Half a month of essential spending.
      bufferAmount: 7000,
      monthsOfData: 6,
      currency: 'MXN',
    });
    expect(report.excludedCurrencies).toEqual(['USD']);
    // A negative projection caps the score at fragile.
    expect(report.result.caps).toContain('negative_projection');
    expect(report.result.score).toBeLessThanOrEqual(49);
  });

  it('without movements the projection and the averages are left out', async () => {
    const finance = financeMock();
    finance.baseline.mockResolvedValue({
      ...baseline,
      monthlyIncome: 0,
      monthlyExpenses: 0,
      monthsOfData: 1,
    });
    finance.essentialMonthlySpend.mockResolvedValue(null);
    const service = new FinancialHealthService(
      finance as unknown as FinanceInputsService,
    );
    const { inputs, result } = await service.compute('u1', '2026-12-07');
    expect(inputs.input.projectedMinBalance).toBeNull();
    expect(inputs.input.monthsOfData).toBe(0);
    expect(result.confidence).toBe('low');
  });
});

describe('FinanceInputsService', () => {
  function setup() {
    const prisma = {
      account: { findMany: jest.fn() },
      recurringOccurrence: { findMany: jest.fn().mockResolvedValue([]) },
      debtChargeInstallment: { findMany: jest.fn().mockResolvedValue([]) },
      recurringExpense: { findMany: jest.fn().mockResolvedValue([]) },
    };
    const budgets = { getBudgetSummary: jest.fn() };
    const cards = { creditUsage: jest.fn() };
    const recurring = {
      summary: jest.fn(),
      upcomingPayments: jest.fn().mockResolvedValue([]),
    };
    const reports = { getCashFlowBaseline: jest.fn() };
    const service = new FinanceInputsService(
      prisma as never,
      reports as never,
      budgets as never,
      cards as never,
      recurring as never,
    );
    return { prisma, budgets, cards, recurring, service };
  }

  it('counts late scheduled payments and missed personal-loan installments', async () => {
    const { prisma, service } = setup();
    prisma.recurringOccurrence.findMany.mockResolvedValue([
      {
        dueDate: new Date('2026-11-20'),
        expectedAmount: 1000,
        paidAmount: 400,
      },
      { dueDate: new Date('2026-12-01'), expectedAmount: 500, paidAmount: 500 },
    ]);
    prisma.debtChargeInstallment.findMany.mockResolvedValue([
      { dueDate: new Date('2026-10-30'), amount: 2000, paidAmount: 0 },
    ]);
    const overdue = await service.overdue('u1', 'MXN', '2026-12-07');
    expect(overdue).toMatchObject({ count: 2, amount: 2600, maxDaysLate: 38 });
    const where = prisma.debtChargeInstallment.findMany.mock.calls[0][0].where;
    expect(where.charge.debt).toMatchObject({
      userId: 'u1',
      loanType: 'personal',
      installmentAmount: null,
    });
  });

  it("leaves a card's purchases in installments out: the card bills them", async () => {
    const { prisma, service } = setup();
    await service.overdue('u1', 'MXN', '2026-12-07');
    const [[args]] = prisma.recurringOccurrence.findMany.mock.calls as [
      [{ where: { recurringExpense: unknown } }],
    ];
    expect(args.where.recurringExpense).toMatchObject({
      userId: 'u1',
      NOT: { debt: { is: { loanType: 'card_installments' } } },
    });
  });

  it("uses the user's card limit before the bank's", async () => {
    const { prisma, cards, service } = setup();
    prisma.account.findMany.mockResolvedValue([
      {
        id: 'c1',
        name: 'A',
        balanceCurrent: -2000,
        metadata: { creditLimit: 8000 },
        linkedAccounts: [{ creditLimit: 20000 }],
      },
      {
        id: 'c2',
        name: 'B',
        balanceCurrent: -1000,
        metadata: null,
        linkedAccounts: [{ creditLimit: 5000 }],
      },
      {
        id: 'c3',
        name: 'C',
        balanceCurrent: -500,
        metadata: null,
        linkedAccounts: [],
      },
    ]);
    cards.creditUsage.mockResolvedValue(null);
    const usage = await service.cardUsage('u1', 'MXN');
    expect(usage.map((c) => c.limit)).toEqual([8000, 5000, null]);
    expect(usage.map((c) => c.used)).toEqual([2000, 1000, 500]);
    expect(FinanceInputsService.utilization(usage)).toBeCloseTo(
      (3000 / 13000) * 100,
    );
  });

  it('has no essential spending until something was classified', async () => {
    const { prisma, service } = setup();
    expect(await service.essentialMonthlySpend('u1', 'MXN', 1000)).toBeNull();
    prisma.recurringExpense.findMany.mockResolvedValue([
      {
        amount: 5000,
        frequency: 'monthly',
        interval: 1,
        essentialLevel: 'essential',
      },
      {
        amount: 200,
        frequency: 'monthly',
        interval: 1,
        essentialLevel: 'dispensable',
      },
    ]);
    expect(await service.essentialMonthlySpend('u1', 'MXN', 1000)).toBe(6000);
  });

  it('budget adherence is the share of caps kept, null without a budget', async () => {
    const { budgets, service } = setup();
    budgets.getBudgetSummary.mockResolvedValueOnce({
      categoryCount: 4,
      categoriesOverBudget: 1,
    });
    expect(await service.budgetAdherence('u1', '2026-12-07')).toBe(0.75);
    budgets.getBudgetSummary.mockRejectedValueOnce(
      new NotFoundError('Budget not found'),
    );
    expect(await service.budgetAdherence('u1', '2026-12-07')).toBeNull();
  });

  it('projects scheduled payments plus the usual spending and income per day', async () => {
    const { recurring, service } = setup();
    recurring.summary.mockResolvedValue({
      totals: [{ currency: 'MXN', monthlyCost: 3044 }],
    });
    recurring.upcomingPayments.mockResolvedValue([
      {
        recurringExpense: { currency: 'MXN' },
        dueDate: new Date('2026-12-10'),
        expectedAmount: 900,
        paidAmount: 0,
        status: 'upcoming',
      },
      {
        recurringExpense: { currency: 'USD' },
        dueDate: new Date('2026-12-11'),
        expectedAmount: 50,
        status: 'upcoming',
      },
      {
        recurringExpense: { currency: 'MXN' },
        dueDate: new Date('2026-12-12'),
        expectedAmount: 123,
        status: 'paid',
      },
    ]);
    const flows = await service.projectionFlows(
      'u1',
      {
        monthlyIncome: 30440,
        monthlyExpenses: 6088,
        monthsOfData: 6,
        currency: 'MXN',
        excludedCurrencies: [],
      },
      '2026-12-07',
      10,
      {
        count: 1,
        amount: 300,
        maxDaysLate: 5,
        items: [{ date: '2026-12-02', amount: 300 }],
      },
    );
    expect(
      flows.outflows.filter((o) => o.amount === 900 || o.amount === 300),
    ).toHaveLength(2);
    expect(
      flows.outflows.some((o) => o.amount === 50 || o.amount === 123),
    ).toBe(false);
    // (6,088 − 3,044) / 30.44 = 100 a day; 30,440 / 30.44 = 1,000 a day.
    expect(
      flows.outflows.filter((o) => Math.round(o.amount) === 100),
    ).toHaveLength(10);
    expect(flows.inflows).toHaveLength(10);
    expect(Math.round(flows.inflows[0].amount)).toBe(1000);
  });
});
