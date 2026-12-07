import { countedInTotalsWhere } from '../categories/category-scope';
import { ReportsService, monthsOfData } from './reports.service';
import { PrismaService } from '../../services/prisma.service';

function prismaMock() {
  return {
    transaction: {
      aggregate: jest.fn(),
      groupBy: jest.fn().mockResolvedValue([]),
    },
    category: { findMany: jest.fn().mockResolvedValue([]) },
    account: {
      findFirst: jest.fn().mockResolvedValue(null),
      findMany: jest.fn().mockResolvedValue([]),
    },
  };
}

describe('ReportsService', () => {
  it('counts the whole month, last day included (UTC), without pending transactions', async () => {
    const prisma = prismaMock();
    prisma.transaction.aggregate
      .mockResolvedValueOnce({ _sum: { amount: 1000 } })
      .mockResolvedValueOnce({ _sum: { amount: 400 } });
    const service = new ReportsService(prisma as unknown as PrismaService);

    const report = await service.getMonthlyReport('user-1', 2026, 10);

    const txnDate = {
      gte: new Date('2026-10-01T00:00:00.000Z'),
      lt: new Date('2026-11-01T00:00:00.000Z'),
    };
    expect(prisma.transaction.aggregate).toHaveBeenCalledWith({
      where: {
        userId: 'user-1',
        isPending: false,
        cancelledAt: null,
        txnDate,
        type: 'income',
        AND: [countedInTotalsWhere()],
      },
      _sum: { amount: true },
    });
    expect(prisma.transaction.aggregate).toHaveBeenCalledWith({
      where: {
        userId: 'user-1',
        isPending: false,
        cancelledAt: null,
        txnDate,
        type: 'expense',
        AND: [countedInTotalsWhere()],
      },
      _sum: { amount: true },
    });
    expect(prisma.transaction.groupBy).toHaveBeenCalledWith({
      by: ['categoryId'],
      where: {
        userId: 'user-1',
        isPending: false,
        cancelledAt: null,
        txnDate,
        type: 'expense',
        categoryId: { not: null },
        AND: [countedInTotalsWhere()],
      },
      _sum: { amount: true },
    });
    expect(report).toMatchObject({
      totalIncome: 1000,
      totalExpenses: 400,
      netIncome: 600,
      currency: 'MXN',
    });
  });

  it('projects with the monthly average of the months with data', async () => {
    const prisma = prismaMock();
    prisma.account.findMany.mockResolvedValue([
      { balanceCurrent: 5000, currency: 'MXN' },
      { balanceCurrent: -1000, currency: 'MXN' },
    ]);
    const twoMonthsAgo = new Date(Date.now() - 50 * 86_400_000);
    prisma.transaction.aggregate
      .mockResolvedValueOnce({ _sum: { amount: 20000 } })
      .mockResolvedValueOnce({ _sum: { amount: 12000 } })
      .mockResolvedValueOnce({ _min: { txnDate: twoMonthsAgo } });
    const service = new ReportsService(prisma as unknown as PrismaService);

    const projection = await service.getCashFlowProjection('user-1', 2);

    // 4,000 now; +10,000 income and -6,000 expenses a month.
    expect(projection.map((p) => p.projectedBalance)).toEqual([8000, 12000]);
    for (const [args] of prisma.transaction.aggregate.mock.calls as [
      { where: Record<string, unknown> },
    ][]) {
      expect(args.where).toMatchObject({ userId: 'user-1', isPending: false });
    }
  });

  it('exposes the baseline the projection starts from', async () => {
    const prisma = prismaMock();
    prisma.account.findMany.mockResolvedValue([
      { balanceCurrent: 5000, currency: 'MXN' },
      { balanceCurrent: -1000, currency: 'USD' },
    ]);
    const twoMonthsAgo = new Date(Date.now() - 50 * 86_400_000);
    prisma.transaction.aggregate
      .mockResolvedValueOnce({ _sum: { amount: 20000 } })
      .mockResolvedValueOnce({ _sum: { amount: 12000 } })
      .mockResolvedValueOnce({ _min: { txnDate: twoMonthsAgo } });
    const service = new ReportsService(prisma as unknown as PrismaService);

    const baseline = await service.getCashFlowBaseline('user-1');

    // Only the primary currency (MXN): the USD account is left out.
    expect(baseline).toEqual({
      currentBalance: 5000,
      monthlyIncome: 10000,
      monthlyExpenses: 6000,
      monthsOfData: 2,
      currency: 'MXN',
      excludedCurrencies: ['USD'],
    });
    for (const [args] of prisma.transaction.aggregate.mock.calls as [
      { where: Record<string, unknown> },
    ][]) {
      expect(args.where).toMatchObject({ currency: 'MXN' });
    }
    expect(prisma.account.findMany).toHaveBeenCalledWith({
      where: { userId: 'user-1', archived: false, includeInTotal: true },
    });
  });

  it('gives a user without accounts or movements a zero baseline in MXN', async () => {
    const prisma = prismaMock();
    prisma.transaction.aggregate
      .mockResolvedValueOnce({ _sum: { amount: null } })
      .mockResolvedValueOnce({ _sum: { amount: null } })
      .mockResolvedValueOnce({ _min: { txnDate: null } });
    const service = new ReportsService(prisma as unknown as PrismaService);

    expect(await service.getCashFlowBaseline('user-1')).toEqual({
      currentBalance: 0,
      monthlyIncome: 0,
      monthlyExpenses: 0,
      monthsOfData: 1,
      currency: 'MXN',
      excludedCurrencies: [],
    });
  });

  it('names the category breakdown in the requested locale with one query', async () => {
    const prisma = prismaMock();
    prisma.transaction.aggregate
      .mockResolvedValueOnce({ _sum: { amount: 0 } })
      .mockResolvedValueOnce({ _sum: { amount: 400 } });
    prisma.transaction.groupBy.mockResolvedValue([
      { categoryId: 'cat-food', _sum: { amount: 300 } },
      { categoryId: 'cat-gone', _sum: { amount: 100 } },
    ]);
    prisma.category.findMany.mockResolvedValue([
      {
        id: 'cat-food',
        key: 'food',
        name: 'Food',
        translations: [{ name: 'Comida' }],
      },
    ]);
    const service = new ReportsService(prisma as unknown as PrismaService);

    const report = await service.getMonthlyReport('user-1', 2026, 10, 'es');

    expect(prisma.category.findMany).toHaveBeenCalledTimes(1);
    expect(prisma.category.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: { in: ['cat-food', 'cat-gone'] } },
      }),
    );
    expect(report.categoryBreakdown).toEqual([
      {
        categoryId: 'cat-food',
        categoryName: 'Comida',
        amount: 300,
        percentage: 75,
      },
      {
        categoryId: 'cat-gone',
        categoryName: 'Unknown',
        amount: 100,
        percentage: 25,
      },
    ]);
  });
});

describe('monthsOfData', () => {
  const now = new Date('2026-10-14T12:00:00Z');

  it('is between 1 and 6 months', () => {
    expect(monthsOfData(null, now)).toBe(1);
    expect(monthsOfData(new Date('2026-10-10T00:00:00Z'), now)).toBe(1);
    expect(monthsOfData(new Date('2026-08-20T00:00:00Z'), now)).toBe(2);
    expect(monthsOfData(new Date('2025-01-01T00:00:00Z'), now)).toBe(6);
  });

  describe('getDailyCashFlow', () => {
    it('adds up income and expenses per UTC day, zeros included', async () => {
      const prisma = prismaMock();
      prisma.transaction.groupBy.mockResolvedValue([
        {
          txnDate: new Date('2026-11-01T00:00:00.000Z'),
          type: 'income',
          _sum: { amount: 1000 },
        },
        {
          txnDate: new Date('2026-11-01T00:00:00.000Z'),
          type: 'expense',
          _sum: { amount: 50 },
        },
        {
          txnDate: new Date('2026-11-03T00:00:00.000Z'),
          type: 'expense',
          _sum: { amount: 20 },
        },
      ]);
      const service = new ReportsService(prisma as unknown as PrismaService);

      const days = await service.getDailyCashFlow(
        'user-1',
        '2026-11-01',
        '2026-11-03',
      );

      expect(prisma.transaction.groupBy).toHaveBeenCalledWith({
        by: ['txnDate', 'type'],
        where: {
          userId: 'user-1',
          isPending: false,
          cancelledAt: null,
          type: { in: ['income', 'expense'] },
          txnDate: {
            gte: new Date('2026-11-01T00:00:00.000Z'),
            lt: new Date('2026-11-04T00:00:00.000Z'),
          },
          AND: [countedInTotalsWhere()],
        },
        _sum: { amount: true },
      });
      expect(days).toEqual([
        { date: '2026-11-01', income: 1000, expenses: 50 },
        { date: '2026-11-02', income: 0, expenses: 0 },
        { date: '2026-11-03', income: 0, expenses: 20 },
      ]);
    });

    it('rejects bad or too long ranges', async () => {
      const service = new ReportsService(
        prismaMock() as unknown as PrismaService,
      );
      await expect(
        service.getDailyCashFlow('u', '2026-11-05', '2026-11-01'),
      ).rejects.toThrow();
      await expect(
        service.getDailyCashFlow('u', '2026-02-30', '2026-03-01'),
      ).rejects.toThrow();
      await expect(
        service.getDailyCashFlow('u', '2026-01-01', '2026-06-01'),
      ).rejects.toThrow();
    });
  });
});
