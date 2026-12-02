import { mockDeep, type DeepMockProxy } from 'jest-mock-extended';
import {
  OccurrenceMatchSource,
  OccurrenceStatus,
  Prisma,
  RecurringMatchStatus,
} from '@finnit/database';

import { PrismaService } from '../../services/prisma.service';
import { ConflictError } from '../../common/exceptions/graphql-error.exception';
import { RecurringExpensesService } from './recurring-expenses.service';
import { RecurringMatchesService } from './recurring-matches.service';

const d = (day: string) => new Date(`${day}T12:00:00.000Z`);
const userId = 'user-1';

describe('RecurringMatchesService', () => {
  let prisma: DeepMockProxy<PrismaService>;
  let recurring: DeepMockProxy<RecurringExpensesService>;
  let service: RecurringMatchesService;

  beforeEach(() => {
    prisma = mockDeep<PrismaService>();
    recurring = mockDeep<RecurringExpensesService>();
    service = new RecurringMatchesService(prisma, recurring);
  });

  const occurrence = (over: Record<string, unknown> = {}) => ({
    id: 'occ-1',
    dueDate: new Date('2026-12-05T00:00:00.000Z'),
    expectedAmount: new Prisma.Decimal(219),
    status: OccurrenceStatus.missed,
    transactionId: null,
    recurringExpense: {
      name: 'Netflix',
      accountId: 'acc-1',
      merchantPattern: null,
      isVariableAmount: false,
      originalCurrency: null,
    },
    ...over,
  });

  describe('suggest', () => {
    it('asks about a charge that names the payment with another amount', async () => {
      prisma.transaction.findMany.mockResolvedValue([
        {
          id: 'tx-raise',
          accountId: 'acc-1',
          txnDate: d('2026-12-06'),
          amount: new Prisma.Decimal(279),
          merchantName: 'NETFLIX.COM',
          description: null,
        },
        {
          id: 'tx-other',
          accountId: 'acc-1',
          txnDate: d('2026-12-06'),
          amount: new Prisma.Decimal(219),
          merchantName: 'OXXO',
          description: null,
        },
      ] as never);
      prisma.recurringOccurrence.findMany.mockResolvedValue([
        occurrence(),
      ] as never);
      prisma.recurringMatchSuggestion.createMany.mockResolvedValue({
        count: 1,
      });

      expect(await service.suggest(userId, ['tx-raise', 'tx-other'])).toBe(1);
      expect(prisma.recurringMatchSuggestion.createMany).toHaveBeenCalledWith({
        data: [
          {
            occurrenceId: 'occ-1',
            transactionId: 'tx-raise',
            reason: 'amount',
            userId,
          },
        ],
        skipDuplicates: true,
      });
    });

    it("leaves other accounts' payments alone", async () => {
      prisma.transaction.findMany.mockResolvedValue([
        {
          id: 'tx-raise',
          accountId: 'acc-2',
          txnDate: d('2026-12-06'),
          amount: new Prisma.Decimal(279),
          merchantName: 'NETFLIX.COM',
          description: null,
        },
      ] as never);
      prisma.recurringOccurrence.findMany.mockResolvedValue([
        occurrence(),
      ] as never);

      expect(await service.suggest(userId, ['tx-raise'])).toBe(0);
      expect(prisma.recurringMatchSuggestion.createMany).not.toHaveBeenCalled();
    });
  });

  describe('accept', () => {
    it('pays the payment with the charge and closes the other questions', async () => {
      prisma.recurringMatchSuggestion.findFirst.mockResolvedValue({
        id: 'm-1',
        userId,
        occurrenceId: 'occ-1',
        transactionId: 'tx-raise',
        status: RecurringMatchStatus.pending,
      } as never);

      await service.accept(userId, 'm-1');

      expect(recurring.markOccurrencePaid).toHaveBeenCalledWith(
        'occ-1',
        userId,
        'tx-raise',
        OccurrenceMatchSource.bank,
      );
      expect(prisma.recurringMatchSuggestion.updateMany).toHaveBeenCalledWith({
        where: {
          id: { not: 'm-1' },
          status: RecurringMatchStatus.pending,
          OR: [{ occurrenceId: 'occ-1' }, { transactionId: 'tx-raise' }],
        },
        data: { status: RecurringMatchStatus.dismissed },
      });
    });

    it('refuses a match already answered', async () => {
      prisma.recurringMatchSuggestion.findFirst.mockResolvedValue({
        id: 'm-1',
        userId,
        status: RecurringMatchStatus.dismissed,
      } as never);
      await expect(service.accept(userId, 'm-1')).rejects.toThrow(
        ConflictError,
      );
    });
  });
});
