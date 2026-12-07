/**
 * The new expense/income form's suggestions (`suggestEntryFields`) on the
 * device, like the API's EntrySuggestionService and with the same rules
 * (`@finnit/rules/entry-suggestion`): the category from merchant rules,
 * automatic names and past movements, the account used most with that
 * merchant, and the pending payment it looks like. The AI is the server's:
 * with `useAi` and nothing found here, the exchange sends the question to
 * the API when there is a connection.
 */
import {
  aliasCategoryFor,
  ENTRY_ACCOUNT_DAYS,
  ENTRY_CATEGORY_DAYS,
  ENTRY_PAYMENT_WINDOW_DAYS,
  entryPaymentMatch,
  favouriteCategory,
  mostUsedAccount,
  sameMerchant,
} from '@finnit/rules/entry-suggestion';
import { merchantKey, ruleKey, ruleText } from '@finnit/rules/merchant';

import { addDays } from '../../finance/dates';
import { readerOf, type Reader, type Row } from '../draft';
import type { LocalContext, RootResolver } from '../local-graphql';
import { categoryIndex, num } from './finance';
import { recurringQueries } from './recurring';

const MAX_NAME_LENGTH = 120;
const OWN_SOURCES = new Set([null, undefined, 'manual', 'rule']);

type EntryType = 'expense' | 'income';

const textOf = (row: Row) => ruleText(row as { merchantName?: string | null; description?: string | null });
const dayOf = (value: unknown) => String(value ?? '').slice(0, 10);
/** Not cancelled, and with its bank text on the device (private ones can't be matched here). */
const counted = (row: Row) => !row.cancelledAt && !row.privateHidden;
const userMovements = (reader: Reader, ctx: LocalContext) => reader.list('Transaction', { userId: ctx.userId });

/**
 * The category the user's own patterns give a typed name (the API's
 * `categoryForName`): a merchant rule, the automatic name's category, the
 * clear favourite of the merchant's movements of the last year. `type`
 * narrows those movements (null: expenses and income).
 */
export async function localCategoryForName(
  ctx: LocalContext,
  name: string,
  type: EntryType | null,
): Promise<{ categoryId: string; source: 'rule' | 'alias' | 'history' } | null> {
  const text = name.trim();
  if (!text) return null;
  const reader = readerOf(ctx);
  const found = await (async () => {
    const key = ruleKey(text);
    if (key) {
      const rules = (await reader.list('MerchantRule', { userId: ctx.userId })).sort((a, b) =>
        String(b.updatedAt).localeCompare(String(a.updatedAt)),
      );
      const rule = rules.find((r) => merchantKey(String(r.pattern)) === key);
      if (rule) return { categoryId: String(rule.categoryId), source: 'rule' as const };
    }
    const aliases = (await reader.list('MerchantAlias', { userId: ctx.userId })).map((a) => ({
      id: a.id,
      matchType: String(a.matchType),
      pattern: String(a.pattern ?? ''),
      active: Boolean(a.active),
      isProtected: Boolean(a.isProtected),
      priority: num(a.priority),
      createdAt: String(a.createdAt),
      categoryId: (a.categoryId as string | null) ?? null,
      displayName: String(a.displayName ?? ''),
    }));
    const aliasCategory = aliasCategoryFor(aliases, text);
    if (aliasCategory) return { categoryId: aliasCategory, source: 'alias' as const };
    const since = addDays(ctx.today, -ENTRY_CATEGORY_DAYS);
    const samples = (await userMovements(reader, ctx)).filter(
      (t) =>
        counted(t) &&
        t.categoryId &&
        (type ? t.type === type : t.type === 'expense' || t.type === 'income') &&
        OWN_SOURCES.has(t.categorySource as string | null | undefined) &&
        dayOf(t.txnDate) >= since,
    );
    const favourite = favouriteCategory(sameMerchant(samples, text, textOf).map((t) => String(t.categoryId)));
    return favourite ? { categoryId: favourite, source: 'history' as const } : null;
  })();
  if (!found || !(await categoryIndex(ctx)).has(found.categoryId)) return null;
  return found;
}

/** The open account used most with that merchant in the last 180 days. */
async function localAccount(ctx: LocalContext, name: string, type: EntryType): Promise<string | null> {
  const reader = readerOf(ctx);
  const since = addDays(ctx.today, -ENTRY_ACCOUNT_DAYS);
  const samples = (await userMovements(reader, ctx)).filter((t) => counted(t) && t.type === type && dayOf(t.txnDate) >= since);
  const open = new Set((await reader.list('Account', { userId: ctx.userId })).filter((a) => !a.archived).map((a) => a.id));
  return mostUsedAccount(
    sameMerchant(samples, name, textOf).map((t) => ({ accountId: String(t.accountId), date: String(t.txnDate) })),
    open,
  );
}

type Payment = {
  occurrenceId: string | null;
  dueDate: string;
  expectedAmount: number;
  status: string | null;
  transactionId?: string | null;
  recurringExpense: {
    id: string;
    name: string;
    merchantPattern: string | null;
    isVariableAmount: boolean;
    originalCurrency: string | null;
    debtId: string | null;
  };
};

/** The pending payment (the device's, virtual ones included) the expense looks like. */
async function localPayment(ctx: LocalContext, name: string, amount: number | null, day: string) {
  const payments = (
    (await recurringQueries.upcomingPayments!(
      {
        from: `${addDays(day, -ENTRY_PAYMENT_WINDOW_DAYS)}T00:00:00.000Z`,
        to: `${addDays(day, ENTRY_PAYMENT_WINDOW_DAYS)}T00:00:00.000Z`,
      },
      ctx,
    )) as Payment[]
  ).filter(
    (p) =>
      p.occurrenceId &&
      (p.status === 'upcoming' || p.status === 'missed' || (p.status === 'paid' && !p.transactionId && !p.recurringExpense.debtId)),
  );
  const occurrenceId = entryPaymentMatch(
    { date: new Date(`${day}T00:00:00.000Z`), amount, text: name },
    payments.map((p) => ({
      id: p.occurrenceId!,
      dueDate: new Date(p.dueDate),
      expectedAmount: p.expectedAmount,
      expenseName: p.recurringExpense.name,
      merchantPattern: p.recurringExpense.merchantPattern,
      isVariableAmount: p.recurringExpense.isVariableAmount,
      originalCurrency: p.recurringExpense.originalCurrency,
    })),
  );
  const found = payments.find((p) => p.occurrenceId === occurrenceId);
  return found
    ? {
        occurrenceId: found.occurrenceId,
        expenseId: found.recurringExpense.id,
        dueDate: found.dueDate,
        name: found.recurringExpense.name,
        amount: found.expectedAmount,
      }
    : null;
}

export const entrySuggestionQueries: Record<string, RootResolver> = {
  async suggestEntryFields(args, ctx) {
    const input = (args.input ?? {}) as { name?: string; amount?: number | null; type?: string; date?: string | null; useAi?: boolean | null };
    const type = input.type;
    if (type !== 'expense' && type !== 'income') throw new Error('Only expenses and income are suggested');
    const name = String(input.name ?? '').trim().slice(0, MAX_NAME_LENGTH);
    const empty = { categoryId: null, categorySource: null, accountId: null, accountSource: null, payment: null };
    if (name.length < 2) return empty;
    const day = input.date ? dayOf(input.date) : ctx.today;
    const amount = input.amount && input.amount > 0 ? input.amount : null;
    const category = await localCategoryForName(ctx, name, type);
    // The AI is the server's: only asked when nothing here gives a category.
    if (!category && input.useAi) throw new Error('OFFLINE_UNSUPPORTED');
    const accountId = await localAccount(ctx, name, type);
    const payment = type === 'expense' ? await localPayment(ctx, name, amount, day) : null;
    return {
      categoryId: category?.categoryId ?? null,
      categorySource: category?.source ?? null,
      accountId,
      accountSource: accountId ? 'history' : null,
      payment,
    };
  },
};
