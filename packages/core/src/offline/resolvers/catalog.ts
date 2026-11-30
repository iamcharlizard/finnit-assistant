/**
 * Categories (usage, references, a merchant's usual category), contacts,
 * automatic names (aliases) and merchant rules answered on the device like
 * the API answers them, from the rows the device keeps.
 */
import { aliasMatches, isValidAliasRegex, originalText } from '@finnit/rules/alias-match';

import { readerOf, type Reader, type Row } from '../draft';
import type { LocalContext, RootResolver } from '../local-graphql';
import { LocalNotFoundError } from './debts';
import { categoryIndex, num, type CategoryNode } from './finance';
import { LocalRuleError } from './recurring';

const ALIAS_PREVIEW_SAMPLES = 20;
const MAX_ALIAS_PATTERN_LENGTH = 200;
const MAX_ALIAS_NAME_LENGTH = 80;
const MATCH_TYPES = ['contains', 'starts_with', 'exact', 'regex'];
const bool = (v: unknown) => Boolean(v);
const str = (v: unknown): string | null => (v === null || v === undefined ? null : String(v));

/** The user's movements (the device's copy). */
export const userMovements = (reader: Reader, ctx: LocalContext) => reader.list('Transaction', { userId: ctx.userId });

/** A movement whose bank text the device doesn't keep (private): it can't be matched here. */
export const textHidden = (row: Row) => bool(row.privateHidden);

// ── Categories ───────────────────────────────────────────────────────────

/** One of the user's own categories (not the catalog's). */
export async function ownCategory(ctx: LocalContext, id: string, action = 'deleted'): Promise<CategoryNode> {
  const category = (await categoryIndex(ctx)).get(id);
  if (!category) throw new LocalNotFoundError('Category not found');
  if (category.isDefault || category.userId !== ctx.userId) throw new LocalRuleError(`Default categories cannot be ${action}`);
  return category;
}

export async function categoryReferences(reader: Reader, ctx: LocalContext, id: string) {
  const movements = await userMovements(reader, ctx);
  const budgets = new Set((await reader.list('Budget', { userId: ctx.userId })).map((b) => b.id));
  return {
    transactions: movements.filter((t) => t.categoryId === id).length,
    children: (await reader.list('Category', { userId: ctx.userId, parentId: id })).length,
    budgetCaps: (await reader.list('BUDGET_CATEGORY', { categoryId: id })).filter((c) => budgets.has(String(c.budgetId))).length,
    rules: (await reader.list('MerchantRule', { userId: ctx.userId, categoryId: id })).length,
    aliases: (await reader.list('MerchantAlias', { userId: ctx.userId, categoryId: id })).length,
    recurring: (await reader.list('RecurringExpense', { userId: ctx.userId, categoryId: id })).length,
  };
}

// ── Aliases ──────────────────────────────────────────────────────────────

export interface ValidAlias {
  matchType: string;
  pattern: string;
  displayName: string;
  categoryId: string | null;
  isPrivate: boolean;
  isProtected: boolean;
  priority: number;
  active: boolean;
  transferAccountId: string | null;
  direction: string | null;
}

/** The API's MerchantAliasesService.validate. */
export async function validateAlias(reader: Reader, ctx: LocalContext, input: Record<string, unknown>, { preview = false } = {}): Promise<ValidAlias> {
  const pattern = typeof input.pattern === 'string' ? input.pattern.trim() : '';
  const displayName = typeof input.displayName === 'string' ? input.displayName.trim() : '';
  const matchType = String(input.matchType);
  if (!MATCH_TYPES.includes(matchType)) throw new LocalRuleError('Unknown match type');
  if (!pattern || pattern.length > MAX_ALIAS_PATTERN_LENGTH) {
    throw new LocalRuleError(`The pattern must have 1 to ${MAX_ALIAS_PATTERN_LENGTH} characters`);
  }
  if ((!preview && !displayName) || displayName.length > MAX_ALIAS_NAME_LENGTH) {
    throw new LocalRuleError(`The display name must have 1 to ${MAX_ALIAS_NAME_LENGTH} characters`);
  }
  if (input.categoryId && !preview && !(await categoryIndex(ctx)).has(String(input.categoryId))) {
    throw new LocalNotFoundError('Category not found');
  }
  if (input.transferAccountId && !preview) {
    const account = await reader.get('Account', String(input.transferAccountId));
    if (!account || account.userId !== ctx.userId) throw new LocalNotFoundError('Account not found');
  }
  if (matchType === 'regex' && !isValidAliasRegex(pattern)) throw new LocalRuleError('Invalid regular expression');
  const isProtected = bool(input.isProtected);
  return {
    matchType,
    pattern,
    displayName,
    categoryId: (input.categoryId as string | undefined) || null,
    isPrivate: bool(input.isPrivate) || isProtected,
    isProtected,
    priority: num(input.priority ?? 0),
    active: input.active === undefined || input.active === null ? true : bool(input.active),
    transferAccountId: (input.transferAccountId as string | undefined) || null,
    direction: input.direction === 'income' || input.direction === 'expense' ? String(input.direction) : null,
  };
}

/** What the movements an alias names add up to between two dates (the API's aliasSpendingSql). */
function aliasSpending(movements: Row[], categories: Map<string, CategoryNode>, aliasId: string, from: string, to: string) {
  const byCurrency = new Map<string, { count: number; total: number }>();
  for (const t of movements) {
    if (t.aliasId !== aliasId || t.aliasName !== null && t.aliasName !== undefined) continue;
    if (t.type !== 'expense' && t.type !== 'income') continue;
    if (String(t.txnDate) < from || String(t.txnDate) > to) continue;
    if (t.categoryId && categories.get(String(t.categoryId))?.excludeFromTotals) continue;
    const row = byCurrency.get(String(t.currency)) ?? { count: 0, total: 0 };
    row.count += 1;
    row.total += t.type === 'expense' ? num(t.amount) : -num(t.amount);
    byCurrency.set(String(t.currency), row);
  }
  let best: { count: number; total: number; currency: string } | null = null;
  for (const [currency, row] of byCurrency) if (!best || row.count > best.count) best = { ...row, currency };
  return best;
}

const iso = (value: unknown) => new Date(String(value)).toISOString();

export async function mapAliases(reader: Reader, ctx: LocalContext, rows: Row[]) {
  const [categories, movements] = await Promise.all([categoryIndex(ctx), userMovements(reader, ctx)]);
  return rows.map((a) => {
    // Without the privacy PIN (never entered offline), a protected rule's pattern stays hidden.
    const locked = bool(a.isProtected);
    return {
      id: a.id,
      matchType: a.matchType ?? 'contains',
      pattern: locked ? null : a.pattern,
      isProtected: bool(a.isProtected),
      locked,
      displayName: a.displayName,
      category: a.categoryId ? (categories.get(String(a.categoryId)) ?? null) : null,
      isPrivate: bool(a.isPrivate),
      priority: num(a.priority),
      active: a.active === undefined ? true : bool(a.active),
      transferAccountId: str(a.transferAccountId),
      direction: str(a.direction),
      matchCount: movements.filter((t) => t.aliasId === a.id).length,
      createdAt: a.createdAt,
      spending: (args: { from: unknown; to: unknown }) => aliasSpending(movements, categories, a.id, iso(args.from), iso(args.to)),
    };
  });
}

const byAliasOrder = (a: Row, b: Row) => num(b.priority) - num(a.priority) || String(b.createdAt).localeCompare(String(a.createdAt));

export const catalogQueries: Record<string, RootResolver> = {
  async categoryUsage(args, ctx) {
    const reader = readerOf(ctx);
    const categories = await categoryIndex(ctx);
    const from = args.dateFrom ? iso(args.dateFrom) : null;
    const to = args.dateTo ? iso(args.dateTo) : null;
    const byCategory = new Map<string, { total: number; count: number }>();
    for (const t of await userMovements(reader, ctx)) {
      if (!t.categoryId || (t.type !== 'income' && t.type !== 'expense')) continue;
      if ((from && String(t.txnDate) < from) || (to && String(t.txnDate) > to)) continue;
      const row = byCategory.get(String(t.categoryId)) ?? { total: 0, count: 0 };
      row.total += t.type === 'expense' ? num(t.amount) : -num(t.amount);
      row.count += 1;
      byCategory.set(String(t.categoryId), row);
    }
    return [...byCategory]
      .filter(([id]) => categories.has(id))
      .map(([id, row]) => ({
        categoryId: id,
        categoryName: categories.get(id)!.name,
        totalAmount: row.total,
        transactionCount: row.count,
        averageAmount: row.count > 0 ? row.total / row.count : 0,
      }))
      .sort((a, b) => Math.abs(b.totalAmount) - Math.abs(a.totalAmount));
  },

  async categoryReferences(args, ctx) {
    await ownCategory(ctx, String(args.id));
    return categoryReferences(readerOf(ctx), ctx, String(args.id));
  },

  async suggestCategoryForMerchant(args, ctx) {
    const merchantName = String((args.input as { merchantName?: string } | undefined)?.merchantName ?? '');
    if (!merchantName) return null;
    const first = (merchantName.split(' ')[0] ?? '').toLowerCase();
    const categories = await categoryIndex(ctx);
    const similar = (await userMovements(readerOf(ctx), ctx))
      .filter((t) => t.categoryId && typeof t.merchantName === 'string' && t.merchantName.toLowerCase().includes(first))
      .sort((a, b) => String(b.txnDate).localeCompare(String(a.txnDate)))
      .slice(0, 10);
    const counts = new Map<string, number>();
    for (const t of similar) counts.set(String(t.categoryId), (counts.get(String(t.categoryId)) ?? 0) + 1);
    let best: { id: string; count: number } | null = null;
    for (const [id, count] of counts) if (!best || count > best.count) best = { id, count };
    return best ? (categories.get(best.id) ?? null) : null;
  },

  async contacts(_args, ctx) {
    return (await readerOf(ctx).list('Contact', { userId: ctx.userId }))
      .sort((a, b) => String(a.name).localeCompare(String(b.name)))
      .map((c) => ({ id: c.id, name: c.name, createdAt: c.createdAt }));
  },

  async merchantAliases(_args, ctx) {
    const reader = readerOf(ctx);
    return mapAliases(reader, ctx, (await reader.list('MerchantAlias', { userId: ctx.userId })).sort(byAliasOrder));
  },

  async merchantRules(_args, ctx) {
    const categories = await categoryIndex(ctx);
    return (await readerOf(ctx).list('MerchantRule', { userId: ctx.userId }))
      .sort((a, b) => String(b.updatedAt).localeCompare(String(a.updatedAt)) || a.id.localeCompare(b.id))
      .map((r) => ({ id: r.id, pattern: r.pattern, category: categories.get(String(r.categoryId)) ?? null, hits: num(r.hits), updatedAt: r.updatedAt }));
  },

  async previewMerchantAlias(args, ctx) {
    const reader = readerOf(ctx);
    const aliasId = (args.aliasId as string | undefined) ?? null;
    if (aliasId) {
      const alias = await reader.get('MerchantAlias', aliasId);
      if (!alias || alias.userId !== ctx.userId) throw new LocalNotFoundError('Alias not found');
      // A protected rule needs the privacy PIN, which only the server checks.
      if (alias.isProtected) throw new Error('OFFLINE_UNSUPPORTED');
    }
    const { matchType, pattern, priority } = await validateAlias(reader, ctx, args.input as Record<string, unknown>, { preview: true });
    // Regular expressions are the server's (Postgres) to evaluate: they
    // differ from JavaScript's, and a slow one must not freeze the phone.
    if (matchType === 'regex') throw new Error('OFFLINE_UNSUPPORTED');
    const aliases = new Map((await reader.list('MerchantAlias', { userId: ctx.userId })).map((a) => [a.id, a]));
    const matched = (await userMovements(reader, ctx))
      .filter((t) => !textHidden(t) && aliasMatches(matchType, originalText(t as never), pattern))
      // Movements of protected rules stay out (no privacy PIN offline).
      .filter((t) => {
        const own = t.aliasId ? aliases.get(String(t.aliasId)) : undefined;
        return !own?.isProtected || own.id === aliasId;
      })
      .sort(
        (a, b) =>
          String(b.txnDate).localeCompare(String(a.txnDate)) ||
          String(b.createdAt).localeCompare(String(a.createdAt)) ||
          b.id.localeCompare(a.id),
      );
    const other = (t: Row) => {
      const own = t.aliasId ? aliases.get(String(t.aliasId)) : undefined;
      return own && own.id !== aliasId ? num(own.priority) : null;
    };
    return {
      count: matched.length,
      withOwnName: matched.filter((t) => t.aliasName !== null && t.aliasName !== undefined).length,
      withOtherRule: matched.filter((t) => (t.aliasName === null || t.aliasName === undefined) && (other(t) ?? -Infinity) > priority).length,
      samples: matched.slice(0, ALIAS_PREVIEW_SAMPLES).map((t) => ({
        transactionId: t.id,
        original: originalText(t as never),
        date: t.txnDate,
        amount: num(t.amount),
        currency: t.currency,
      })),
    };
  },
};
