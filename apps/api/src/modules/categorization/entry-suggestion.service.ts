import { Injectable, Logger } from '@nestjs/common';
import { OccurrenceStatus, TransactionType } from '@finnit/database';
import {
  ENTRY_ACCOUNT_DAYS,
  ENTRY_PAYMENT_WINDOW_DAYS,
  entryPaymentMatch,
  mostUsedAccount,
  sameMerchant,
} from '@finnit/rules/entry-suggestion';
import { ruleText } from '@finnit/rules/merchant';

import { ValidationError } from '../../common/exceptions/graphql-error.exception';
import {
  addDays,
  localToday,
  toLocalDateOnly,
} from '../../common/utils/local-date.util';
import { PrismaService } from '../../services/prisma.service';
import { RecurringExpensesService } from '../recurring-expenses/recurring-expenses.service';
import { CategorizationService } from './categorization.service';
import {
  EntryAccountSource,
  EntryCategorySource,
  EntryFieldsSuggestion,
  EntryPaymentSuggestion,
  SuggestEntryFieldsInput,
} from './dto/entry-suggestion.dto';
import { categoryForName, longestWord } from './entry-category';

/** Longest typed name looked at. */
const MAX_NAME_LENGTH = 120;
/** Past movements read when looking for a merchant's usual account. */
const ACCOUNT_SAMPLE_LIMIT = 500;
/** AI calls per user per minute (one per pause in typing). */
export const AI_CALLS_PER_MINUTE = 12;
const MINUTE_MS = 60_000;

const EMPTY: EntryFieldsSuggestion = {
  categoryId: null,
  categorySource: null,
  accountId: null,
  accountSource: null,
  payment: null,
};

/**
 * The new expense/income form's suggestions once a name is typed: the
 * category (rules, automatic names, history; then the AI when asked), the
 * account used most with that merchant, and the pending scheduled payment
 * it looks like (expenses). Nothing is saved; a part that fails is null.
 */
@Injectable()
export class EntrySuggestionService {
  private readonly logger = new Logger(EntrySuggestionService.name);
  /** Recent AI calls per user (in-memory; enough for a light limit). */
  private readonly aiCalls = new Map<string, number[]>();

  constructor(
    private readonly prisma: PrismaService,
    private readonly categorization: CategorizationService,
    private readonly recurring: RecurringExpensesService,
  ) {}

  async suggest(
    userId: string,
    input: SuggestEntryFieldsInput,
  ): Promise<EntryFieldsSuggestion> {
    const { type } = input;
    if (type !== TransactionType.expense && type !== TransactionType.income) {
      throw new ValidationError('Only expenses and income are suggested');
    }
    const name = input.name.trim().slice(0, MAX_NAME_LENGTH);
    if (name.length < 2) return EMPTY;
    const date = input.date ? toLocalDateOnly(input.date) : localToday();
    const amount = input.amount && input.amount > 0 ? input.amount : null;

    const [category, accountId, payment] = await Promise.all([
      this.safe(categoryForName(this.prisma, userId, name, type), 'category'),
      this.safe(this.account(userId, name, type), 'account'),
      type === TransactionType.expense
        ? this.safe(this.payment(userId, name, amount, date), 'payment')
        : null,
    ]);

    let categoryId = category?.categoryId ?? null;
    let categorySource = category
      ? (category.source as EntryCategorySource)
      : null;
    if (!categoryId && input.useAi && this.takeAiCall(userId)) {
      categoryId = await this.categorization.aiCategoryForName(
        userId,
        name,
        amount ?? 0,
        type,
      );
      categorySource = categoryId ? EntryCategorySource.ai : null;
    }

    return {
      categoryId,
      categorySource,
      accountId,
      accountSource: accountId ? EntryAccountSource.history : null,
      payment,
    };
  }

  /** The open account used most with that merchant in the last 180 days. */
  private async account(
    userId: string,
    name: string,
    type: TransactionType,
  ): Promise<string | null> {
    const word = longestWord(name);
    if (!word) return null;
    const contains = { contains: word, mode: 'insensitive' as const };
    const [samples, open] = await Promise.all([
      this.prisma.transaction.findMany({
        where: {
          userId,
          type,
          cancelledAt: null,
          txnDate: { gte: addDays(localToday(), -ENTRY_ACCOUNT_DAYS) },
          OR: [{ merchantName: contains }, { description: contains }],
        },
        select: {
          merchantName: true,
          description: true,
          accountId: true,
          txnDate: true,
        },
        orderBy: { txnDate: 'desc' },
        take: ACCOUNT_SAMPLE_LIMIT,
      }),
      this.prisma.account.findMany({
        where: { userId, archived: false },
        select: { id: true },
      }),
    ]);
    return mostUsedAccount(
      sameMerchant(samples, name, ruleText).map((row) => ({
        accountId: row.accountId,
        date: row.txnDate.toISOString(),
      })),
      new Set(open.map((a) => a.id)),
    );
  }

  /**
   * The pending scheduled payment (a recurring expense's or a loan's) due
   * within 10 days of the date whose name the typed one carries; with an
   * amount, also close to it (the "¿Es el pago de…?" rule). The same
   * payments the form can pay: open ones, and those marked paid by hand
   * without a movement (not loans').
   */
  private async payment(
    userId: string,
    name: string,
    amount: number | null,
    date: Date,
  ): Promise<EntryPaymentSuggestion | null> {
    const payments = (
      await this.recurring.upcomingPayments(userId, {
        from: addDays(date, -ENTRY_PAYMENT_WINDOW_DAYS),
        to: addDays(date, ENTRY_PAYMENT_WINDOW_DAYS),
      })
    ).filter(
      (p) =>
        p.occurrenceId &&
        (p.status === OccurrenceStatus.upcoming ||
          p.status === OccurrenceStatus.missed ||
          (p.status === OccurrenceStatus.paid &&
            !p.transactionId &&
            !p.recurringExpense.debtId)),
    );
    const occurrenceId = entryPaymentMatch(
      { date, amount, text: name },
      payments.map((p) => ({
        id: p.occurrenceId!,
        dueDate: p.dueDate,
        expectedAmount: p.expectedAmount,
        expenseName: p.recurringExpense.name,
        merchantPattern: p.recurringExpense.merchantPattern ?? null,
        isVariableAmount: p.recurringExpense.isVariableAmount,
        originalCurrency: p.recurringExpense.originalCurrency ?? null,
      })),
    );
    const found = payments.find((p) => p.occurrenceId === occurrenceId);
    return found
      ? {
          occurrenceId: found.occurrenceId!,
          expenseId: found.recurringExpense.id,
          dueDate: found.dueDate,
          name: found.recurringExpense.name,
          amount: found.expectedAmount,
        }
      : null;
  }

  /** Whether this user may ask the AI now (12 calls a minute). */
  private takeAiCall(userId: string, now = Date.now()): boolean {
    const recent = (this.aiCalls.get(userId) ?? []).filter(
      (at) => now - at < MINUTE_MS,
    );
    if (recent.length >= AI_CALLS_PER_MINUTE) {
      this.aiCalls.set(userId, recent);
      return false;
    }
    recent.push(now);
    this.aiCalls.set(userId, recent);
    if (this.aiCalls.size > 10_000) this.prune(now);
    return true;
  }

  private prune(now: number) {
    for (const [userId, calls] of this.aiCalls) {
      if (calls.every((at) => now - at >= MINUTE_MS)) {
        this.aiCalls.delete(userId);
      }
    }
  }

  private async safe<T>(promise: Promise<T>, part: string): Promise<T | null> {
    try {
      return await promise;
    } catch (error) {
      this.logger.warn(
        `Entry suggestion without ${part}: ${(error as Error).message}`,
      );
      return null;
    }
  }
}
