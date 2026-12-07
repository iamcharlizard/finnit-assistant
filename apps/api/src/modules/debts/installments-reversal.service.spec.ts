import { mockDeep, DeepMockProxy } from 'jest-mock-extended';
import { Prisma } from '@finnit/database';

import { PrismaService } from '../../services/prisma.service';
import {
  ConflictError,
  ValidationError,
} from '../../common/exceptions/graphql-error.exception';
import { countedInTotalsWhere } from '../categories/category-scope';
import { DebtsService } from './debts.service';
import { LoanLinksService } from './loan-links.service';
import { InstallmentsReversalService } from './installments-reversal.service';

const day = (d: string) => new Date(`${d}T00:00:00Z`);

const credit = (extra: Record<string, unknown> = {}) => ({
  id: 'credit-1',
  userId: 'user-1',
  accountId: 'card-1',
  type: 'adjustment',
  amount: new Prisma.Decimal(5098),
  balanceEffect: new Prisma.Decimal(5098),
  txnDate: day('2026-06-09'),
  isPending: false,
  cancelledAt: null,
  account: { type: 'credit' },
  bankDifferenceOf: null,
  transferFrom: null,
  transferTo: null,
  debtPayments: [],
  debtCharge: null,
  debtDisbursement: null,
  debtReversal: null,
  ...extra,
});

const plan = (extra: Record<string, unknown> = {}) => ({
  id: 'debt-1',
  name: 'Regalo mamá',
  principal: new Prisma.Decimal(5098),
  startDate: day('2026-06-07'),
  installmentsTotal: 3,
  linkedAccountId: 'card-1',
  purchaseTransactionId: null,
  reversalTransactionId: null,
  purchaseTransaction: null,
  ...extra,
});

describe('InstallmentsReversalService', () => {
  let prisma: DeepMockProxy<PrismaService>;
  let debts: DeepMockProxy<DebtsService>;
  let links: DeepMockProxy<LoanLinksService>;
  let service: InstallmentsReversalService;

  beforeEach(() => {
    prisma = mockDeep<PrismaService>();
    debts = mockDeep<DebtsService>();
    links = mockDeep<LoanLinksService>();
    prisma.inTransaction.mockImplementation((work: unknown) =>
      (work as (tx: unknown) => Promise<unknown>)(prisma),
    );
    service = new InstallmentsReversalService(prisma, debts, links);
  });

  describe('options', () => {
    it.each([
      [
        'an expense',
        { balanceEffect: new Prisma.Decimal(-5098) },
        'Only a credit',
      ],
      ['a debit account', { account: { type: 'debit' } }, 'credit card'],
      [
        'the bank difference',
        { bankDifferenceOf: { id: 'card-1' } },
        'difference',
      ],
      ['a transfer side', { transferTo: { id: 't1' } }, 'transfer'],
      ['a cancelled one', { cancelledAt: day('2026-06-10') }, 'cancelled'],
    ])('refuses %s', async (_label, extra, message) => {
      prisma.transaction.findFirst.mockResolvedValue(credit(extra) as never);
      const result = service.options('user-1', 'credit-1');
      await expect(result).rejects.toThrow(ValidationError);
      await expect(result).rejects.toThrow(message);
    });

    it('proposes the only plan that fits, then expenses without a plan', async () => {
      prisma.transaction.findFirst.mockResolvedValue(credit() as never);
      prisma.debt.findMany.mockResolvedValue([
        plan(),
        plan({
          id: 'debt-2',
          name: 'Otra',
          principal: new Prisma.Decimal(900),
        }),
        // Its purchase came after the credit: not listed.
        plan({ id: 'debt-3', startDate: day('2026-06-20') }),
      ] as never);
      prisma.transaction.findMany.mockResolvedValue([
        {
          id: 'expense-9',
          amount: new Prisma.Decimal(5098),
          txnDate: day('2026-04-01'),
          merchantName: 'VIEJA',
          description: null,
          aliasName: null,
          isPrivate: false,
          alias: null,
        },
      ] as never);

      const options = await service.options('user-1', 'credit-1');
      expect(options).toMatchObject({
        accountId: 'card-1',
        amount: 5098,
        linked: null,
        suggestedKey: 'plan:debt-1',
      });
      expect(options.candidates.map((c) => [c.key, c.fits])).toEqual([
        ['plan:debt-1', true],
        ['plan:debt-2', false],
        ['purchase:expense-9', false],
      ]);
    });
  });

  describe('link', () => {
    it("refuses a credit that is another plan's reversal", async () => {
      prisma.debt.findFirst.mockResolvedValue(plan() as never);
      prisma.transaction.findFirst.mockResolvedValue(
        credit({ debtReversal: { id: 'debt-2', name: 'Otra' } }) as never,
      );
      await expect(
        service.link('user-1', 'debt-1', 'credit-1'),
      ).rejects.toThrow(ConflictError);
    });

    it('refuses a plan that already has another reversal', async () => {
      prisma.debt.findFirst.mockResolvedValue(
        plan({ reversalTransactionId: 'credit-0' }) as never,
      );
      prisma.transaction.findFirst.mockResolvedValue(credit() as never);
      await expect(
        service.link('user-1', 'debt-1', 'credit-1'),
      ).rejects.toThrow('unlink it first');
    });

    it('refuses a credit on another card', async () => {
      prisma.debt.findFirst.mockResolvedValue(plan() as never);
      prisma.transaction.findFirst.mockResolvedValue(
        credit({ accountId: 'card-2' }) as never,
      );
      await expect(
        service.link('user-1', 'debt-1', 'credit-1'),
      ).rejects.toThrow(ValidationError);
    });

    it('sets the reversal and the purchase, then links the installments', async () => {
      prisma.debt.findFirst.mockResolvedValue(plan() as never);
      prisma.transaction.findFirst
        .mockResolvedValueOnce(credit() as never)
        .mockResolvedValueOnce({
          id: 'purchase-1',
          type: 'expense',
          accountId: 'card-1',
          debtPurchase: null,
          debtPayments: [],
          recurringPayment: null,
        } as never);
      prisma.debt.findUniqueOrThrow.mockResolvedValue({
        ...plan({ purchaseTransactionId: 'purchase-1' }),
        recurringExpense: {
          occurrences: [
            {
              id: 'occ-1',
              dueDate: day('2026-06-07'),
              expectedAmount: new Prisma.Decimal(1699.33),
              transactionId: null,
            },
            {
              id: 'occ-2',
              dueDate: day('2026-07-07'),
              expectedAmount: new Prisma.Decimal(1699.33),
              transactionId: null,
            },
          ],
        },
      } as never);
      prisma.transaction.findMany.mockResolvedValue([
        {
          id: 'inst-1',
          amount: new Prisma.Decimal(1699.33),
          txnDate: day('2026-06-09'),
        },
      ] as never);

      await service.link('user-1', 'debt-1', 'credit-1', 'purchase-1');

      expect(prisma.debt.update).toHaveBeenCalledWith({
        where: { id: 'debt-1' },
        data: {
          reversalTransactionId: 'credit-1',
          purchaseTransactionId: 'purchase-1',
        },
      });
      expect(links.link).toHaveBeenCalledWith('user-1', 'occ-1', 'inst-1');
      expect(links.link).toHaveBeenCalledTimes(1);
    });
  });

  it('unlink refuses a plan without a reversal', async () => {
    prisma.debt.findFirst.mockResolvedValue({
      id: 'debt-1',
      reversalTransactionId: null,
    } as never);
    await expect(service.unlink('user-1', 'debt-1')).rejects.toThrow(
      ValidationError,
    );
  });
});

describe('countedInTotalsWhere', () => {
  it('leaves out a purchase whose plan has its reversal linked', () => {
    expect(countedInTotalsWhere()).toEqual({
      AND: [
        {
          OR: [
            { categoryId: null },
            { category: { is: { excludeFromTotals: false } } },
          ],
        },
        {
          NOT: {
            debtPurchase: { is: { reversalTransactionId: { not: null } } },
          },
        },
      ],
    });
  });
});
