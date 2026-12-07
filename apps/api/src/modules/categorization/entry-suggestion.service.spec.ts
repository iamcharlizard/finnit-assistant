import { mockDeep, DeepMockProxy } from 'jest-mock-extended';
import { OccurrenceStatus, TransactionType } from '@finnit/database';

import { ValidationError } from '../../common/exceptions/graphql-error.exception';
import { PrismaService } from '../../services/prisma.service';
import { RecurringExpensesService } from '../recurring-expenses/recurring-expenses.service';
import { CategorizationService } from './categorization.service';
import {
  EntryAccountSource,
  EntryCategorySource,
} from './dto/entry-suggestion.dto';
import {
  AI_CALLS_PER_MINUTE,
  EntrySuggestionService,
} from './entry-suggestion.service';

const userId = 'user-1';

const movement = (text: string, patch: Record<string, unknown> = {}) => ({
  merchantName: text,
  description: null,
  categoryId: 'streaming',
  accountId: 'card',
  txnDate: new Date('2026-11-09T00:00:00.000Z'),
  ...patch,
});

const payment = (patch: Record<string, unknown> = {}) => ({
  occurrenceId: 'occ-netflix',
  dueDate: new Date('2026-12-09T00:00:00.000Z'),
  expectedAmount: 219,
  status: OccurrenceStatus.upcoming,
  transactionId: undefined,
  recurringExpense: {
    id: 'rec-netflix',
    name: 'Netflix',
    merchantPattern: 'NETFLIX.COM',
    isVariableAmount: false,
    originalCurrency: undefined,
    debtId: undefined,
  },
  ...patch,
});

describe('EntrySuggestionService', () => {
  let prisma: DeepMockProxy<PrismaService>;
  let categorization: DeepMockProxy<CategorizationService>;
  let recurring: DeepMockProxy<RecurringExpensesService>;
  let service: EntrySuggestionService;

  beforeEach(() => {
    prisma = mockDeep<PrismaService>();
    categorization = mockDeep<CategorizationService>();
    recurring = mockDeep<RecurringExpensesService>();
    prisma.merchantRule.findMany.mockResolvedValue([]);
    prisma.$queryRaw.mockResolvedValue([]);
    prisma.merchantAlias.findMany.mockResolvedValue([]);
    prisma.transaction.findMany.mockResolvedValue([]);
    prisma.account.findMany.mockResolvedValue([
      { id: 'card' },
      { id: 'cash' },
    ] as never);
    prisma.category.findFirst.mockImplementation(
      (args) => ({ id: (args as { where: { id: string } }).where.id }) as never,
    );
    recurring.upcomingPayments.mockResolvedValue([]);
    service = new EntrySuggestionService(prisma, categorization, recurring);
  });

  const suggest = (patch: Record<string, unknown> = {}) =>
    service.suggest(userId, {
      name: 'Netflix',
      type: TransactionType.expense,
      date: '2026-12-06',
      ...patch,
    });

  it('suggests a learned rule first', async () => {
    prisma.merchantRule.findMany.mockResolvedValue([
      { pattern: 'NETFLIX', categoryId: 'subscriptions' },
    ] as never);
    prisma.transaction.findMany.mockResolvedValue([
      movement('Netflix'),
    ] as never);

    const result = await suggest();

    expect(result.categoryId).toBe('subscriptions');
    expect(result.categorySource).toBe(EntryCategorySource.rule);
  });

  it("falls back to the merchant's history for the category and the account", async () => {
    prisma.transaction.findMany.mockResolvedValue([
      movement('Netflix'),
      movement('NETFLIX', {
        accountId: 'cash',
        txnDate: new Date('2026-11-20'),
      }),
      movement('Netflix', {
        accountId: 'cash',
        txnDate: new Date('2026-10-01'),
      }),
      movement('Spotify', { categoryId: 'music', accountId: 'card' }),
    ] as never);

    const result = await suggest();

    expect(result).toMatchObject({
      categoryId: 'streaming',
      categorySource: EntryCategorySource.history,
      accountId: 'cash',
      accountSource: EntryAccountSource.history,
    });
    expect(categorization.aiCategoryForName).not.toHaveBeenCalled();
  });

  it('skips archived accounts', async () => {
    prisma.transaction.findMany.mockResolvedValue([
      movement('Netflix', { accountId: 'old-card' }),
    ] as never);
    const result = await suggest();
    expect(result.accountId).toBeNull();
  });

  it('asks the AI only with useAi when nothing else found a category', async () => {
    categorization.aiCategoryForName.mockResolvedValue('entertainment');

    expect((await suggest()).categoryId).toBeNull();
    const result = await suggest({ useAi: true, amount: 219 });

    expect(result.categoryId).toBe('entertainment');
    expect(result.categorySource).toBe(EntryCategorySource.ai);
    expect(categorization.aiCategoryForName).toHaveBeenCalledWith(
      userId,
      'Netflix',
      219,
      TransactionType.expense,
    );
  });

  it('gives no category when the AI is off (never an error)', async () => {
    categorization.aiCategoryForName.mockResolvedValue(null);
    const result = await suggest({ useAi: true });
    expect(result.categoryId).toBeNull();
    expect(result.categorySource).toBeNull();
  });

  it('limits the AI calls per user', async () => {
    categorization.aiCategoryForName.mockResolvedValue(null);
    for (let i = 0; i < AI_CALLS_PER_MINUTE + 3; i++) {
      await suggest({ useAi: true });
    }
    expect(categorization.aiCategoryForName).toHaveBeenCalledTimes(
      AI_CALLS_PER_MINUTE,
    );
  });

  it('suggests the pending payment the name and amount point to', async () => {
    recurring.upcomingPayments.mockResolvedValue([
      payment(),
      payment({
        occurrenceId: 'occ-paid',
        status: OccurrenceStatus.paid,
        transactionId: 'tx-1',
      }),
    ] as never);

    const result = await suggest({ amount: 219 });

    expect(result.payment).toEqual({
      occurrenceId: 'occ-netflix',
      expenseId: 'rec-netflix',
      dueDate: new Date('2026-12-09T00:00:00.000Z'),
      name: 'Netflix',
      amount: 219,
    });
    const [, range] = recurring.upcomingPayments.mock.calls[0];
    expect(range.from).toEqual(new Date('2026-11-26T00:00:00.000Z'));
    expect(range.to).toEqual(new Date('2026-12-16T00:00:00.000Z'));
  });

  it('leaves the payment out when the amount is far off, for income, or when paid', async () => {
    recurring.upcomingPayments.mockResolvedValue([payment()] as never);
    expect((await suggest({ amount: 5_000 })).payment).toBeNull();
    expect(
      (await suggest({ type: TransactionType.income })).payment,
    ).toBeNull();
    recurring.upcomingPayments.mockResolvedValue([
      payment({ status: OccurrenceStatus.paid, transactionId: 'tx-1' }),
    ] as never);
    expect((await suggest()).payment).toBeNull();
  });

  it('keeps the other parts when one fails', async () => {
    recurring.upcomingPayments.mockRejectedValue(new Error('boom'));
    prisma.transaction.findMany.mockResolvedValue([
      movement('Netflix'),
    ] as never);
    const result = await suggest();
    expect(result.payment).toBeNull();
    expect(result.categoryId).toBe('streaming');
  });

  it('answers nothing for a name too short and refuses transfers', async () => {
    expect(await suggest({ name: 'N' })).toEqual({
      categoryId: null,
      categorySource: null,
      accountId: null,
      accountSource: null,
      payment: null,
    });
    await expect(
      suggest({ type: TransactionType.transfer }),
    ).rejects.toBeInstanceOf(ValidationError);
  });
});
