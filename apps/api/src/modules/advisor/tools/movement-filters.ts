/**
 * The filters of `search_movements`: read from the tool's input, names
 * resolved to the user's categories and accounts, and turned into a Prisma
 * `where`. Search terms are applied after the query (accents don't matter
 * and private text is never searched while the PIN is locked).
 */
import type { Prisma } from '@finnit/database';
import { addDaysTo, addMonthsTo, monthDiff } from '@finnit/rules/advisor-math';
import { ToolInputError } from '../facts';
import { safeName } from '../guardrails';
import {
  countedInTotalsWhere,
  visibleCategoryWhere,
} from '../../categories/category-scope';
import { dateOf } from './common';
import {
  oneOf,
  optionalBoolean,
  optionalDay,
  optionalNumber,
  optionalString,
  optionalStringList,
} from './input';
import { closestNames, matchName, type NamedItem } from './name-match';
import type { ToolContext, ToolDeps } from './tool.types';

export const MOVEMENT_TYPES = [
  'income',
  'expense',
  'transfer',
  'adjustment',
] as const;
export type MovementType = (typeof MOVEMENT_TYPES)[number];

/** confirmed and in_process count in totals; pending and cancelled don't. */
export const MOVEMENT_STATUSES = [
  'confirmed',
  'in_process',
  'pending',
  'cancelled',
] as const;
export type MovementStatus = (typeof MOVEMENT_STATUSES)[number];

/** How the movement got in (bank = synced, receipt = a photo read). */
export const MOVEMENT_SOURCES = [
  'manual',
  'bank',
  'receipt',
  'sms',
  'statement',
] as const;
export type MovementSource = (typeof MOVEMENT_SOURCES)[number];
const SOURCE_COLUMN = {
  manual: 'manual',
  bank: 'imported',
  receipt: 'ocr',
  sms: 'sms',
  statement: 'statement',
} as const;
export const sourceOf = (column: string): MovementSource =>
  (Object.entries(SOURCE_COLUMN).find(([, c]) => c === column)?.[0] ??
    'manual') as MovementSource;

export const ACCOUNT_TYPES = [
  'cash',
  'debit',
  'credit',
  'savings',
  'ewallet',
] as const;

export const SEARCH_PERIODS = [
  'this_month',
  'last_month',
  'last_3_months',
  'last_6_months',
  'last_12_months',
  'this_year',
  'last_year',
] as const;

export const CATEGORIZED = [
  'any',
  'only_categorized',
  'only_uncategorized',
] as const;

/** Longest range one search covers. */
export const MAX_SEARCH_MONTHS = 24;

export interface NamedRef {
  ref: string;
  name: string;
}

export interface Unmatched {
  kind: 'category' | 'account';
  name: string;
  /** Names the user has that look alike (to ask which one). */
  suggestions: string[];
}

export interface MovementFilters {
  /** `YYYY-MM-DD`, both included. */
  from: string;
  to: string;
  /** Null: the primary currency. */
  currency: string | null;
  types: MovementType[];
  statuses: MovementStatus[];
  sources: MovementSource[] | null;
  accountTypes: (typeof ACCOUNT_TYPES)[number][] | null;
  categoryIds: string[] | null;
  excludeCategoryIds: string[];
  categorized: (typeof CATEGORIZED)[number];
  accountIds: string[] | null;
  excludeAccountIds: string[];
  searchTerms: string[];
  excludeSearchTerms: string[];
  minAmount: number | null;
  maxAmount: number | null;
  /** Leave out categories the user marked "no cuenta en sumas". */
  countedOnly: boolean;
  /** What the filters resolved to, for the model. */
  categories: NamedRef[];
  excludedCategories: NamedRef[];
  accounts: NamedRef[];
  excludedAccounts: NamedRef[];
  unmatched: Unmatched[];
  /** Names for groups and rows ("Parent › Child", the account's name). */
  categoryLabel(id: string): string;
  accountLabel(id: string): string;
}

/** The days a period covers (`to` never after today). */
export function periodRange(
  today: string,
  period: (typeof SEARCH_PERIODS)[number],
): { from: string; to: string } {
  const month = today.slice(0, 7);
  const year = Number(today.slice(0, 4));
  const lastDayOf = (m: string) => addDaysTo(`${addMonthsTo(m, 1)}-01`, -1);
  switch (period) {
    case 'this_month':
      return { from: `${month}-01`, to: today };
    case 'last_month': {
      const prev = addMonthsTo(month, -1);
      return { from: `${prev}-01`, to: lastDayOf(prev) };
    }
    case 'last_3_months':
    case 'last_6_months':
    case 'last_12_months': {
      const n = Number(period.split('_')[1]);
      return { from: `${addMonthsTo(month, -(n - 1))}-01`, to: today };
    }
    case 'this_year':
      return { from: `${year}-01-01`, to: today };
    case 'last_year':
      return { from: `${year - 1}-01-01`, to: `${year - 1}-12-31` };
  }
}

type Input = Record<string, unknown>;

/** Every ref in `refs` resolved (accounts take `a…` or a card's `c…`). */
function resolveRefs(
  ctx: ToolContext,
  refs: string[] | undefined,
  kinds: ('k' | 'a' | 'c')[],
): string[] {
  return (refs ?? []).map((ref) => {
    const kind = kinds.find((k) => ref.startsWith(k)) ?? kinds[0];
    return ctx.refs.resolve(ref, kind);
  });
}

/** Reads and resolves the filters; names that match nothing go to `unmatched`. */
export async function readMovementFilters(
  deps: ToolDeps,
  ctx: ToolContext,
  input: Input,
): Promise<MovementFilters> {
  const period = oneOf(input, 'period', SEARCH_PERIODS, 'last_3_months');
  const range = periodRange(ctx.today, period);
  const from = optionalDay(input, 'from') ?? range.from;
  let to = optionalDay(input, 'to') ?? range.to;
  if (to > ctx.today) to = ctx.today;
  if (from > to) throw new ToolInputError('from must be on or before to');
  if (monthDiff(from.slice(0, 7), to.slice(0, 7)) >= MAX_SEARCH_MONTHS) {
    throw new ToolInputError(
      `the range can cover at most ${MAX_SEARCH_MONTHS} months`,
    );
  }
  const currency = optionalString(input, 'currency')?.toUpperCase() ?? null;
  if (currency !== null && !/^[A-Z]{3}$/.test(currency)) {
    throw new ToolInputError('currency must be a 3-letter code like USD');
  }

  const categoryRefs = optionalStringList(input, 'categoryRefs');
  const categoryNames = optionalStringList(input, 'categoryNames');
  const excludeCategoryRefs = optionalStringList(input, 'excludeCategoryRefs');
  const excludeCategoryNames = optionalStringList(
    input,
    'excludeCategoryNames',
  );
  const accountRefs = optionalStringList(input, 'accountRefs');
  const accountNames = optionalStringList(input, 'accountNames');
  const excludeAccountRefs = optionalStringList(input, 'excludeAccountRefs');
  const excludeAccountNames = optionalStringList(input, 'excludeAccountNames');

  const unmatched: Unmatched[] = [];
  const categories = await categoryCatalog(deps, ctx);
  const pickCategories = (refs?: string[], names?: string[]) => {
    const ids = resolveRefs(ctx, refs, ['k']);
    for (const name of names ?? []) {
      const found = matchName(name, categories.items);
      if (found.ids.length) ids.push(...found.ids);
      else
        unmatched.push({
          kind: 'category',
          name: safeName(name),
          suggestions: closestNames(name, categories.items),
        });
    }
    return categories.withChildren(ids);
  };
  const included =
    categoryRefs || categoryNames
      ? pickCategories(categoryRefs, categoryNames)
      : null;
  const excluded = pickCategories(excludeCategoryRefs, excludeCategoryNames);

  const accounts = await accountCatalog(deps, ctx);
  const pickAccounts = (refs?: string[], names?: string[]) => {
    const ids = resolveRefs(ctx, refs, ['a', 'c']);
    for (const name of names ?? []) {
      const found = matchName(name, accounts);
      if (found.ids.length) ids.push(...found.ids);
      else
        unmatched.push({
          kind: 'account',
          name: safeName(name),
          suggestions: closestNames(name, accounts),
        });
    }
    return [...new Set(ids)];
  };
  const accountIds =
    accountRefs || accountNames
      ? pickAccounts(accountRefs, accountNames)
      : null;
  const excludeAccountIds = pickAccounts(
    excludeAccountRefs,
    excludeAccountNames,
  );

  const minAmount = optionalNumber(input, 'minAmount', { min: 0 }) ?? null;
  const maxAmount = optionalNumber(input, 'maxAmount', { min: 0 }) ?? null;
  if (minAmount !== null && maxAmount !== null && minAmount > maxAmount) {
    throw new ToolInputError('minAmount must not be more than maxAmount');
  }
  // Asking for a category by name or ref means wanting it, even one the
  // user left out of the sums.
  const countedOnly =
    optionalBoolean(input, 'countedOnly') ?? included === null;

  const categoryRef = (id: string): NamedRef => ({
    ref: ctx.refs.ref('k', id),
    name: categories.label(id),
  });
  const accountRef = (id: string): NamedRef => ({
    ref: ctx.refs.ref('a', id),
    name: accounts.find((a) => a.id === id)?.label ?? '—',
  });

  return {
    from,
    to,
    currency,
    types: optionalStringList(input, 'types', { values: MOVEMENT_TYPES }) ?? [
      'income',
      'expense',
    ],
    statuses: optionalStringList(input, 'statuses', {
      values: MOVEMENT_STATUSES,
    }) ?? ['confirmed', 'in_process'],
    sources:
      optionalStringList(input, 'sources', { values: MOVEMENT_SOURCES }) ??
      null,
    accountTypes:
      optionalStringList(input, 'accountTypes', { values: ACCOUNT_TYPES }) ??
      null,
    categoryIds: included,
    excludeCategoryIds: excluded,
    categorized: oneOf(input, 'categorized', CATEGORIZED, 'any'),
    accountIds,
    excludeAccountIds,
    searchTerms: optionalStringList(input, 'searchTerms', { max: 10 }) ?? [],
    excludeSearchTerms:
      optionalStringList(input, 'excludeSearchTerms', { max: 10 }) ?? [],
    minAmount,
    maxAmount,
    countedOnly,
    categories: (included ?? []).map(categoryRef),
    excludedCategories: excluded.map(categoryRef),
    accounts: (accountIds ?? []).map(accountRef),
    excludedAccounts: excludeAccountIds.map(accountRef),
    unmatched,
    categoryLabel: (id) => categories.label(id),
    accountLabel: (id) => accounts.find((a) => a.id === id)?.label ?? '—',
  };
}

/** The user's categories with every name they answer to, and their subcategories. */
export async function categoryCatalog(deps: ToolDeps, ctx: ToolContext) {
  const rows = await deps.prisma.category.findMany({
    where: visibleCategoryWhere(ctx.userId),
    select: {
      id: true,
      parentId: true,
      name: true,
      translations: { select: { locale: true, name: true } },
    },
  });
  const byId = new Map(rows.map((r) => [r.id, r]));
  const localized = (id: string) => {
    const row = byId.get(id);
    if (!row) return '';
    return (
      row.translations.find((t) => t.locale === ctx.locale)?.name ?? row.name
    );
  };
  const children = new Map<string, string[]>();
  for (const row of rows) {
    if (!row.parentId) continue;
    children.set(row.parentId, [...(children.get(row.parentId) ?? []), row.id]);
  }
  const items: NamedItem[] = rows.map((row) => {
    const own = [
      localized(row.id),
      row.name,
      ...row.translations.map((t) => t.name),
    ];
    const parent = row.parentId ? localized(row.parentId) : null;
    return {
      id: row.id,
      names: parent ? [...own, ...own.map((n) => `${parent} ${n}`)] : own,
    };
  });
  return {
    items,
    /** "Parent › Child" for subcategories, so equal names can be told apart. */
    label(id: string): string {
      const row = byId.get(id);
      const name = safeName(localized(id), '—');
      return row?.parentId
        ? `${safeName(localized(row.parentId), '—')} › ${name}`
        : name;
    },
    withChildren(ids: string[]): string[] {
      const out = new Set<string>();
      const add = (id: string) => {
        if (out.has(id)) return;
        out.add(id);
        for (const child of children.get(id) ?? []) add(child);
      };
      ids.forEach(add);
      return [...out];
    },
  };
}

/** The user's accounts (archived too: their history counts) by name. */
export async function accountCatalog(deps: ToolDeps, ctx: ToolContext) {
  const rows = await deps.prisma.account.findMany({
    where: { userId: ctx.userId },
    select: { id: true, name: true },
  });
  return rows.map((row) => ({
    id: row.id,
    names: [row.name],
    label: safeName(row.name, '—'),
  }));
}

const STATUS_WHERE: Record<MovementStatus, Prisma.TransactionWhereInput> = {
  confirmed: { isPending: false, cancelledAt: null, inProcess: false },
  in_process: { isPending: false, cancelledAt: null, inProcess: true },
  pending: { isPending: true, cancelledAt: null },
  cancelled: { cancelledAt: { not: null } },
};

/** The query for the filters (search terms and currency are applied after it). */
export function movementWhere(
  userId: string,
  f: MovementFilters,
): Prisma.TransactionWhereInput {
  const and: Prisma.TransactionWhereInput[] = [
    { OR: f.statuses.map((s) => STATUS_WHERE[s]) },
  ];
  if (f.countedOnly) and.push(countedInTotalsWhere());
  if (f.categoryIds !== null) {
    and.push({ categoryId: { in: f.categoryIds } });
  }
  if (f.excludeCategoryIds.length) {
    and.push({
      OR: [
        { categoryId: null },
        { categoryId: { notIn: f.excludeCategoryIds } },
      ],
    });
  }
  if (f.categorized === 'only_categorized')
    and.push({ categoryId: { not: null } });
  if (f.categorized === 'only_uncategorized') and.push({ categoryId: null });
  if (f.accountIds !== null) and.push({ accountId: { in: f.accountIds } });
  if (f.excludeAccountIds.length) {
    and.push({ accountId: { notIn: f.excludeAccountIds } });
  }
  if (f.accountTypes) and.push({ account: { type: { in: f.accountTypes } } });
  if (f.sources) {
    and.push({ source: { in: f.sources.map((s) => SOURCE_COLUMN[s]) } });
  }
  if (f.minAmount !== null) and.push({ amount: { gte: f.minAmount } });
  if (f.maxAmount !== null) and.push({ amount: { lte: f.maxAmount } });
  return {
    userId,
    type: { in: f.types },
    txnDate: { gte: dateOf(f.from), lt: dateOf(addDaysTo(f.to, 1)) },
    AND: and,
  };
}
