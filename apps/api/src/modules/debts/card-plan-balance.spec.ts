import { mockDeep, DeepMockProxy } from 'jest-mock-extended';
import { Prisma } from '@finnit/database';
import { PrismaService } from '../../services/prisma.service';
import { CardPlanBalanceError } from '../../common/exceptions/graphql-error.exception';
import { CardInstallmentsService } from './card-installments.service';
import { CardPlanBalance } from './dto/debt.dto';
import {
  CARD_PLAN_BALANCE_DESCRIPTION,
  assertCardPlanBalance,
} from './card-plan-balance';

jest.mock('../../common/utils/local-date.util', () => ({
  localToday: () => new Date('2026-11-28T00:00:00Z'),
}));

const day = (d: string) => new Date(`${d}T00:00:00Z`);

/** A standalone plan of 12 × 500 on a manual card. */
const plan = (extra: Record<string, unknown> = {}) => ({
  id: 'debt-1',
  loanType: 'card_installments',
  linkedAccountId: 'card-1',
  purchaseTransactionId: null,
  reversalTransactionId: null,
  cardBalanceFrom: null,
  ...extra,
});

describe('card plans put in the card balance (cardBalanceFrom)', () => {
  let prisma: DeepMockProxy<PrismaService>;
  let recurring: { markPaidInTransaction: jest.Mock };
  let debts: { findById: jest.Mock };
  let service: CardInstallmentsService;

  beforeEach(() => {
    prisma = mockDeep<PrismaService>();
    recurring = { markPaidInTransaction: jest.fn().mockResolvedValue(true) };
    debts = { findById: jest.fn().mockResolvedValue({ id: 'debt-1' }) };
    service = new CardInstallmentsService(
      prisma,
      debts as never,
      recurring as never,
    );
    prisma.$transaction.mockImplementation(((fn: (tx: unknown) => unknown) =>
      fn(prisma)) as never);
    prisma.account.findFirst.mockResolvedValue({
      id: 'card-1',
      type: 'credit',
      currency: 'MXN',
      _count: { linkedAccounts: 0 },
    } as never);
    prisma.debt.findMany.mockResolvedValue([]);
  });

  describe('assertCardPlanBalance', () => {
    it('allows a standalone plan on a manual card', async () => {
      await expect(
        assertCardPlanBalance(prisma, 'u1', plan() as never),
      ).resolves.toBeUndefined();
    });

    it.each([
      ['another loan type', { loanType: 'personal' }],
      ['a plan with its purchase charge', { purchaseTransactionId: 't1' }],
      ['a plan with its reversal', { reversalTransactionId: 't2' }],
      ['a plan already in the balance', { cardBalanceFrom: day('2026-11-01') }],
    ])('refuses %s', async (_label, extra) => {
      const error = await assertCardPlanBalance(
        prisma,
        'u1',
        plan(extra) as never,
      ).catch((e: unknown) => e);
      expect(error).toBeInstanceOf(CardPlanBalanceError);
      expect((error as CardPlanBalanceError).extensions).toMatchObject({
        code: 'VALIDATION_ERROR',
        reason: 'cardPlanBalanceNotAllowed',
      });
    });

    it('refuses a card connected to a bank, and other accounts', async () => {
      prisma.account.findFirst.mockResolvedValueOnce({
        type: 'credit',
        _count: { linkedAccounts: 1 },
      } as never);
      await expect(
        assertCardPlanBalance(prisma, 'u1', plan() as never),
      ).rejects.toBeInstanceOf(CardPlanBalanceError);
      prisma.account.findFirst.mockResolvedValueOnce({
        type: 'debit',
        _count: { linkedAccounts: 0 },
      } as never);
      await expect(
        assertCardPlanBalance(prisma, 'u1', plan() as never),
      ).rejects.toBeInstanceOf(CardPlanBalanceError);
    });
  });

  it('bills plans with their charge or put in the balance, not reversed ones', async () => {
    await service.billInstallments(prisma, null, day('2026-11-28'));
    const where = prisma.debt.findMany.mock.calls[0][0]!.where!;
    expect(where).toMatchObject({
      loanType: 'card_installments',
      OR: [
        { purchaseTransactionId: { not: null } },
        { cardBalanceFrom: { not: null } },
      ],
      reversalTransactionId: null,
      status: 'active',
    });
  });

  it('marks a due installment of a plan in the balance paid without a movement', async () => {
    prisma.debt.findMany.mockResolvedValueOnce([
      {
        id: 'debt-1',
        recurringExpense: {
          occurrences: [
            { id: 'o1', dueDate: day('2026-11-07'), expectedAmount: 500 },
          ],
        },
      },
    ] as never);
    const billed = await service.billInstallments(
      prisma,
      'debt-1',
      day('2026-11-28'),
    );
    expect(billed).toBe(1);
    expect(recurring.markPaidInTransaction).toHaveBeenCalledWith(
      prisma,
      'o1',
      null,
      'manual',
    );
    expect(prisma.debtPayment.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        debtId: 'debt-1',
        isHistorical: true,
        amount: 500,
      }),
    });
  });

  it('never links a synced purchase to a plan already in the balance', async () => {
    prisma.transaction.findMany.mockResolvedValue([
      {
        id: 'buy',
        accountId: 'card-1',
        amount: new Prisma.Decimal(6000),
        txnDate: day('2026-11-20'),
        merchantName: 'Liverpool',
        description: 'Liverpool',
      },
    ] as never);
    prisma.debt.findMany.mockResolvedValue([
      {
        ...plan({ cardBalanceFrom: day('2026-11-20') }),
        name: 'Liverpool',
        description: null,
        principal: 6000,
        startDate: day('2026-11-20'),
        installmentsTotal: 12,
        recurringExpense: { merchantPattern: null, occurrences: [] },
      },
    ] as never);
    const link = jest.spyOn(service, 'linkPurchase');
    await expect(service.linkSyncedPurchases('u1', ['buy'])).resolves.toBe(0);
    expect(link).not.toHaveBeenCalled();
  });

  describe('setCardPlanBalance', () => {
    beforeEach(() => {
      prisma.debt.findFirst.mockResolvedValue(plan() as never);
      prisma.debt.updateMany.mockResolvedValue({ count: 1 });
    });

    it('included: dates the plan and bills what is due, no movement', async () => {
      await service.setCardPlanBalance(
        'u1',
        'debt-1',
        CardPlanBalance.included,
      );
      expect(prisma.debt.updateMany).toHaveBeenCalledWith({
        where: { id: 'debt-1', cardBalanceFrom: null },
        data: { cardBalanceFrom: day('2026-11-28') },
      });
      expect(prisma.transaction.create).not.toHaveBeenCalled();
      // Billing ran for this plan.
      expect(prisma.debt.findMany.mock.calls[0][0]!.where).toMatchObject({
        id: 'debt-1',
      });
      expect(debts.findById).toHaveBeenCalledWith('debt-1', 'u1');
    });

    it('add: an adjustment puts what is left on the card', async () => {
      prisma.debt.findUniqueOrThrow.mockResolvedValue({
        principal: 6000,
        totalToRepay: 6000,
        charges: [],
        payments: [{ amount: 500 }],
      } as never);
      prisma.transaction.create.mockResolvedValue({ id: 'adj' } as never);
      await service.setCardPlanBalance('u1', 'debt-1', CardPlanBalance.add);
      expect(prisma.transaction.create).toHaveBeenCalledWith({
        data: expect.objectContaining({
          accountId: 'card-1',
          type: 'adjustment',
          amount: 5500,
          balanceEffect: -5500,
          description: CARD_PLAN_BALANCE_DESCRIPTION,
          txnDate: day('2026-11-28'),
        }),
      });
      expect(prisma.account.update).toHaveBeenCalledWith({
        where: { id: 'card-1' },
        data: { balanceCurrent: { increment: -5500 } },
      });
    });

    it('refuses a plan another call already put in the balance', async () => {
      prisma.debt.updateMany.mockResolvedValue({ count: 0 });
      await expect(
        service.setCardPlanBalance('u1', 'debt-1', CardPlanBalance.add),
      ).rejects.toBeInstanceOf(CardPlanBalanceError);
      expect(prisma.transaction.create).not.toHaveBeenCalled();
    });

    it('refuses plans on a card connected to a bank', async () => {
      prisma.account.findFirst.mockResolvedValue({
        type: 'credit',
        _count: { linkedAccounts: 1 },
      } as never);
      await expect(
        service.setCardPlanBalance('u1', 'debt-1', CardPlanBalance.included),
      ).rejects.toBeInstanceOf(CardPlanBalanceError);
      expect(prisma.debt.updateMany).not.toHaveBeenCalled();
    });
  });
});
