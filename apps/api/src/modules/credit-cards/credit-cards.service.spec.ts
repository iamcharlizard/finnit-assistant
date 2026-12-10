import { mockDeep, DeepMockProxy } from 'jest-mock-extended';

import { PrismaService } from '../../services/prisma.service';
import { NotificationsService } from '../notifications/notifications.service';
import { CreditCardRemindersService } from './credit-card-reminders.service';
import {
  CreditCardsService,
  INTEREST_CATEGORY_KEY,
} from './credit-cards.service';

jest.mock('../../common/utils/local-date.util', () => ({
  localToday: () => new Date('2026-11-28T00:00:00Z'),
}));

const day = (d: string) => new Date(`${d}T00:00:00Z`);

describe('CreditCardsService', () => {
  let prisma: DeepMockProxy<PrismaService>;
  let service: CreditCardsService;

  const card = (extra: Record<string, unknown> = {}) => ({
    id: 'card-1',
    userId: 'user-1',
    name: 'Nu',
    type: 'credit',
    currency: 'MXN',
    balanceCurrent: -5000,
    bankDifferenceTransactionId: null,
    creditCardTerms: {
      statementDay: 7,
      paymentDueDay: 27,
      interestRateAnnual: 36,
    },
    linkedAccounts: [],
    ...extra,
  });

  beforeEach(() => {
    prisma = mockDeep<PrismaService>();
    service = new CreditCardsService(prisma);
    prisma.statementImport.findMany.mockResolvedValue([]);
    prisma.recurringOccurrence.findMany.mockResolvedValue([]);
    prisma.debt.findMany.mockResolvedValue([]);
    prisma.category.findFirst.mockResolvedValue({ id: 'interest' } as never);
    // After the Nov 7 cut-off: a 1,000 charge and a 3,000 payment.
    prisma.transaction.findMany.mockResolvedValue([
      {
        id: 't1',
        type: 'expense',
        amount: 1000,
        balanceEffect: -1000,
        isPending: false,
        txnDate: day('2026-11-10'),
        categoryId: null,
      },
      {
        id: 't2',
        type: 'transfer',
        amount: 3000,
        balanceEffect: 3000,
        isPending: false,
        txnDate: day('2026-11-15'),
        categoryId: null,
      },
    ] as never);
  });

  it('computes the cycle whose payment is due now', async () => {
    prisma.account.findFirst.mockResolvedValue(card() as never);

    const period = await service.period('user-1', 'card-1');

    expect(period).toMatchObject({
      id: 'card-1:2026-11-07',
      statementDate: day('2026-11-07'),
      paymentDueDate: day('2026-11-27'),
      balanceAtStatement: 7000,
      noInterestPayment: 7000,
      paid: 3000,
      remaining: 4000,
      status: 'unpaid',
      connected: false,
      interestRecorded: false,
      interestCategoryId: 'interest',
    });
    // 4,000 × (36% / 360) × 10 days (to the Dec 7 cut-off) × 1.16
    expect(period?.interestEstimate).toBeCloseTo(46.4, 2);
    expect(prisma.category.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { key: INTEREST_CATEGORY_KEY, userId: null },
      }),
    );
  });

  it('asks no interest of cards that import from a bank', async () => {
    prisma.account.findFirst.mockResolvedValue(
      card({ linkedAccounts: [{ id: 'l1' }] }) as never,
    );
    const period = await service.period('user-1', 'card-1');
    expect(period).toMatchObject({ connected: true, interestEstimate: null });
  });

  it('is null without cut-off and payment days, and for other accounts', async () => {
    prisma.account.findFirst.mockResolvedValueOnce(
      card({ creditCardTerms: null }) as never,
    );
    expect(await service.period('user-1', 'card-1')).toBeNull();
    prisma.account.findFirst.mockResolvedValueOnce(
      card({ type: 'debit' }) as never,
    );
    expect(await service.period('user-1', 'card-1')).toBeNull();
    prisma.account.findFirst.mockResolvedValueOnce(null);
    await expect(service.period('user-1', 'card-1')).rejects.toThrow(
      'Account not found',
    );
  });

  it('lists cycles newest first with the cut-off as cursor', async () => {
    prisma.account.findFirst.mockResolvedValue(card() as never);
    const page = await service.periods('user-1', 'card-1', 2);
    expect(page.edges.map((e) => e.cursor)).toEqual([
      '2026-12-07',
      '2026-11-07',
    ]);
    expect(page.edges[0].node.status).toBe('open');
    expect(page.pageInfo.endCursor).toBe('2026-11-07');
  });

  describe('a purchase moved to installments (bank reversal linked)', () => {
    const plan = (purchase: string, reversal: string) => ({
      id: 'debt-1',
      name: 'Regalo mamá',
      startDate: day(purchase),
      installmentsTotal: 3,
      installmentAmount: 1699.33,
      totalToRepay: 5098,
      principal: 5098,
      purchaseTransaction: { txnDate: day(purchase) },
      reversalTransaction: {
        id: 'rev',
        txnDate: day(reversal),
        cancelledAt: null,
      },
      recurringExpense: { occurrences: [] as unknown[] },
    });
    const rows = (purchase: string, reversal: string) => [
      {
        id: 'buy',
        type: 'expense',
        amount: 5098,
        balanceEffect: -5098,
        isPending: false,
        txnDate: day(purchase),
        categoryId: null,
      },
      {
        id: 'rev',
        type: 'adjustment',
        amount: 5098,
        balanceEffect: 5098,
        isPending: false,
        txnDate: day(reversal),
        categoryId: null,
      },
      {
        id: 'inst-1',
        type: 'expense',
        amount: 1699.33,
        balanceEffect: -1699.33,
        isPending: false,
        txnDate: day(reversal),
        categoryId: null,
      },
    ];

    it('reversed after the cut-off: the credit pays nothing, the rest is deferred', async () => {
      prisma.account.findFirst.mockResolvedValue(
        card({ balanceCurrent: -1699.33 }) as never,
      );
      const p = plan('2026-11-07', '2026-11-09');
      p.recurringExpense.occurrences = [
        { dueDate: day('2026-11-07'), expectedAmount: 1699.33 },
        { dueDate: day('2026-12-07'), expectedAmount: 1699.33 },
        { dueDate: day('2027-01-07'), expectedAmount: 1699.34 },
      ];
      prisma.debt.findMany.mockResolvedValue([p] as never);
      prisma.transaction.findMany.mockResolvedValue(
        rows('2026-11-07', '2026-11-09') as never,
      );

      const period = await service.period('user-1', 'card-1', '2026-11-07');
      expect(period?.balanceAtStatement).toBeCloseTo(5098, 2);
      expect(period?.paid).toBe(0);
      expect(period?.noInterestPayment).toBeCloseTo(1699.33, 2);
    });

    it('reversed before the cut-off: billed month by month, no payment', async () => {
      prisma.account.findFirst.mockResolvedValue(
        card({ balanceCurrent: -1699.33 }) as never,
      );
      const p = plan('2026-10-20', '2026-10-22');
      p.recurringExpense.occurrences = [
        { dueDate: day('2026-11-07'), expectedAmount: 1699.33 },
        { dueDate: day('2026-12-07'), expectedAmount: 1699.33 },
        { dueDate: day('2027-01-07'), expectedAmount: 1699.34 },
      ];
      prisma.debt.findMany.mockResolvedValue([p] as never);
      prisma.transaction.findMany.mockResolvedValue(
        rows('2026-10-20', '2026-10-22') as never,
      );

      // The credit lands in the October cycle's payment window.
      const october = await service.period('user-1', 'card-1', '2026-10-07');
      expect(october?.paid).toBe(0);
      const november = await service.period('user-1', 'card-1', '2026-11-07');
      expect(november?.balanceAtStatement).toBeCloseTo(1699.33, 2);
      expect(november?.deferredInstallments).toBe(0);
      expect(november?.noInterestPayment).toBeCloseTo(1699.33, 2);
    });

    it('creditUsage: a reversed purchase is no longer charged whole', async () => {
      prisma.account.findFirst.mockResolvedValue({
        balanceCurrent: -1699.33,
      } as never);
      const p = plan('2026-11-07', '2026-11-09');
      p.recurringExpense.occurrences = [
        { dueDate: day('2026-12-07'), expectedAmount: 1699.33 },
        { dueDate: day('2027-01-07'), expectedAmount: 1699.34 },
      ];
      prisma.debt.findMany.mockResolvedValue([p] as never);
      const usage = await service.creditUsage('user-1', 'card-1');
      // Owed 1,699.33 now; the 3,398.67 still to come isn't in the balance.
      expect(usage).toMatchObject({
        used: 1699.33,
        installments: 0,
        oneOff: 1699.33,
        outside: 3398.67,
        plans: 1,
      });
    });
  });

  describe('a plan without its charge put in the balance (manual card)', () => {
    // "Deuda actual" 10,000 already has an MSI with 12 × 500 left.
    const cuts = [
      '2026-12-07',
      '2027-01-07',
      '2027-02-07',
      '2027-03-07',
      '2027-04-07',
      '2027-05-07',
      '2027-06-07',
      '2027-07-07',
      '2027-08-07',
      '2027-09-07',
      '2027-10-07',
      '2027-11-07',
    ];
    const occurrences = cuts.map((c) => ({
      dueDate: day(c),
      expectedAmount: 500,
    }));
    const plan = {
      id: 'debt-1',
      name: 'Pantalla',
      startDate: day('2026-11-28'),
      installmentsTotal: 12,
      installmentAmount: 500,
      totalToRepay: 6000,
      principal: 6000,
      cardBalanceFrom: day('2026-11-28'),
      purchaseTransaction: null,
      reversalTransaction: null,
      recurringExpense: { occurrences },
    };

    beforeEach(() => {
      prisma.debt.findMany.mockResolvedValue([plan] as never);
      // The opening balance, recorded today.
      prisma.transaction.findMany.mockResolvedValue([
        {
          id: 'opening',
          type: 'adjustment',
          amount: 10000,
          balanceEffect: -10000,
          isPending: false,
          txnDate: day('2026-11-28'),
          categoryId: null,
        },
      ] as never);
      // Its first installment, still without a movement.
      prisma.recurringOccurrence.findMany.mockResolvedValue([
        {
          dueDate: day('2026-12-07'),
          expectedAmount: 500,
          recurringExpense: { debtId: 'debt-1' },
        },
      ] as never);
    });

    it("the cycle's no-interest payment leaves the installments to come out", async () => {
      prisma.account.findFirst.mockResolvedValue(
        card({ balanceCurrent: -10000 }) as never,
      );
      const period = await service.period('user-1', 'card-1', '2026-12-07');
      expect(period?.balanceAtStatement).toBe(10000);
      expect(period?.pendingInstallments).toBe(0);
      expect(period?.deferredInstallments).toBe(5500);
      expect(period?.noInterestPayment).toBe(4500);
    });

    it('creditUsage: what is left is inside the 10,000 used', async () => {
      prisma.account.findFirst.mockResolvedValue({
        balanceCurrent: -10000,
      } as never);
      const usage = await service.creditUsage('user-1', 'card-1');
      expect(usage).toMatchObject({
        used: 10000,
        installments: 6000,
        oneOff: 4000,
        outside: 0,
        plans: 1,
      });
    });

    it('creditUsage: from a later day it is still outside', async () => {
      prisma.account.findFirst.mockResolvedValue({
        balanceCurrent: -10000,
      } as never);
      prisma.debt.findMany.mockResolvedValue([
        { ...plan, cardBalanceFrom: day('2026-12-01') },
      ] as never);
      const usage = await service.creditUsage('user-1', 'card-1');
      expect(usage).toMatchObject({ used: 10000, outside: 6000 });
    });
  });

  it('notices interest recorded in the next cycle', async () => {
    prisma.account.findFirst.mockResolvedValue(card() as never);
    prisma.transaction.findMany.mockResolvedValue([
      {
        id: 't3',
        type: 'expense',
        amount: 46,
        balanceEffect: -46,
        isPending: false,
        txnDate: day('2026-11-28'),
        categoryId: 'interest',
      },
    ] as never);
    const period = await service.period('user-1', 'card-1', '2026-11-07');
    expect(period?.interestRecorded).toBe(true);
  });
});

describe('CreditCardRemindersService', () => {
  it('reminds once per card, cut-off and kind, in the user language', async () => {
    const prisma = mockDeep<PrismaService>();
    const cards = mockDeep<CreditCardsService>();
    const notifications = mockDeep<NotificationsService>();
    const service = new CreditCardRemindersService(
      prisma,
      cards,
      notifications,
    );
    cards.cardsWithTerms.mockResolvedValue([
      {
        id: 'card-1',
        userId: 'user-1',
        name: 'Nu',
        currency: 'MXN',
        balance: -5000,
        terms: { statementDay: 7, paymentDueDay: 27 },
        interestRateAnnual: 36,
        connected: false,
        bankDifferenceId: null,
      },
    ]);
    prisma.user.findMany.mockResolvedValue([
      { id: 'user-1', locale: 'es' },
    ] as never);
    cards.figures.mockResolvedValue([
      {
        id: 'card-1:2026-11-07',
        accountId: 'card-1',
        periodStart: day('2026-10-08'),
        statementDate: day('2026-11-07'),
        paymentDueDate: day('2026-11-27'),
        balanceAtStatement: 7000,
        pendingInstallments: 0,
        noInterestPayment: 7000,
        minimumPayment: null,
        paid: 3000,
        remaining: 4000,
        status: 'unpaid',
        fromStatement: false,
        connected: false,
        interestEstimate: 46.4,
        interestRecorded: false,
        interestCategoryId: 'interest',
        interestRateAnnual: 36,
        currency: 'MXN',
      },
    ] as never);
    notifications.notify.mockResolvedValue(true);

    expect(await service.remind('2026-11-28')).toBe(1);
    expect(notifications.notify).toHaveBeenCalledWith({
      userId: 'user-1',
      type: 'card_unpaid',
      title: 'Nu: no se cubrió el pago',
      message: expect.stringContaining('Registra los intereses'),
      relatedEntityType: 'credit_card_cycle',
      relatedEntityId: 'card-1:2026-11-07:unpaid',
    });

    expect(prisma.user.findMany).toHaveBeenCalledWith({
      where: { id: { in: ['user-1'] }, deletionRequestedAt: null },
      select: { id: true, locale: true },
    });

    notifications.notify.mockClear();
    expect(await service.remind('2026-11-20')).toBe(0);
    expect(notifications.notify).not.toHaveBeenCalled();
  });

  it('skips users with a pending account deletion', async () => {
    const prisma = mockDeep<PrismaService>();
    const cards = mockDeep<CreditCardsService>();
    const notifications = mockDeep<NotificationsService>();
    const service = new CreditCardRemindersService(
      prisma,
      cards,
      notifications,
    );
    cards.cardsWithTerms.mockResolvedValue([
      {
        id: 'card-1',
        userId: 'user-1',
        name: 'Nu',
        currency: 'MXN',
        balance: -5000,
        terms: { statementDay: 7, paymentDueDay: 27 },
        interestRateAnnual: 36,
        connected: false,
        bankDifferenceId: null,
      },
    ]);
    // The query filters them out: no user comes back.
    prisma.user.findMany.mockResolvedValue([] as never);

    expect(await service.remind('2026-11-28')).toBe(0);
    expect(cards.figures).not.toHaveBeenCalled();
    expect(notifications.notify).not.toHaveBeenCalled();
  });
});
