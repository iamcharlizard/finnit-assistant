import { cents, monthDiff } from '@finnit/rules/advisor-math';
import { isPrivateMovement, safeName } from '../guardrails';
import { healthReport } from './common';
import { oneOf, optionalNumber } from './input';
import {
  ACCOUNT_TYPES,
  CATEGORIZED,
  MOVEMENT_SOURCES,
  MOVEMENT_STATUSES,
  MOVEMENT_TYPES,
  SEARCH_PERIODS,
  movementWhere,
  readMovementFilters,
  sourceOf,
  type MovementStatus,
  type MovementType,
} from './movement-filters';
import { movementBlocks } from './movements-blocks';
import { normalizeName } from './name-match';
import { objectSchema, type AdvisorTool, type ToolDeps } from './tool.types';

export const GROUP_BY = [
  'category',
  'parent_category',
  'account',
  'account_type',
  'month',
  'type',
  'status',
  'source',
  'name',
  'search_term',
  'none',
] as const;
export type GroupBy = (typeof GROUP_BY)[number];

const SORTS = ['date_desc', 'date_asc', 'amount_desc', 'amount_asc'] as const;
/** Rows one search reads at most (a safety net; 24 months is far below it). */
const MAX_ROWS = 20_000;
const MAX_GROUPS = 25;

const list = (values: readonly string[], description: string) => ({
  type: 'array',
  items: { type: 'string', enum: [...values] },
  description,
});
const strings = (description: string) => ({
  type: 'array',
  items: { type: 'string' },
  description,
});

/** One movement as the tool works with it. */
export interface FoundMovement {
  id: string;
  type: MovementType;
  status: MovementStatus;
  source: (typeof MOVEMENT_SOURCES)[number];
  amount: number;
  /** Money into its account (income, a transfer or adjustment that adds). */
  flow: 'in' | 'out';
  day: string;
  month: string;
  categoryId: string | null;
  parentCategoryId: string | null;
  accountId: string;
  accountType: (typeof ACCOUNT_TYPES)[number];
  /** The name the user gave it (or the merchant's); null when none or hidden. */
  name: string | null;
  /** Private while the PIN is locked: no name, no category shown. */
  hidden: boolean;
  /** The first search term it matched. */
  term: string | null;
}

export function movementsSearchTool(deps: ToolDeps): AdvisorTool {
  return {
    name: 'search_movements',
    description:
      'Find and add up the user\'s movements with any filter: period or from/to (default last_3_months, at most 24 months), types (default income and expense), statuses (default confirmed and in_process, which count), categories and accounts by ref or by the name the user says (excludeCategoryNames for "don\'t count X"; subcategories follow their parent), account types, sources, uncategorized only, amount range and search terms in the movement\'s name (e.g. an employer or a store). Totals in and out, monthly averages, groups (groupBy: by category, account, month, name, search_term, …) and the latest or largest movements. One currency at a time (default the primary one; currency "USD" for others). Names that match nothing come back in unmatched with suggestions: ask the user which one.',
    parameters: objectSchema({
      period: { type: 'string', enum: [...SEARCH_PERIODS] },
      from: { type: 'string', description: 'YYYY-MM-DD, overrides period' },
      to: { type: 'string', description: 'YYYY-MM-DD, overrides period' },
      types: list(MOVEMENT_TYPES, 'Default income and expense'),
      statuses: list(
        MOVEMENT_STATUSES,
        'Default confirmed and in_process (the ones that count)',
      ),
      categoryRefs: strings('Category refs (k1…) to include'),
      categoryNames: strings('Category names as the user says them'),
      excludeCategoryRefs: strings('Category refs to leave out'),
      excludeCategoryNames: strings('Category names to leave out'),
      categorized: { type: 'string', enum: [...CATEGORIZED] },
      accountRefs: strings('Account (a1…) or card (c1…) refs to include'),
      accountNames: strings('Account or card names as the user says them'),
      excludeAccountRefs: strings('Account or card refs to leave out'),
      excludeAccountNames: strings('Account or card names to leave out'),
      accountTypes: list(ACCOUNT_TYPES, 'Only accounts of these types'),
      sources: list(MOVEMENT_SOURCES, 'bank = synced from a bank'),
      searchTerms: strings('Words in the movement name; any of them'),
      excludeSearchTerms: strings('Leave out movements whose name has these'),
      minAmount: { type: 'number', minimum: 0 },
      maxAmount: { type: 'number', minimum: 0 },
      countedOnly: {
        type: 'boolean',
        description:
          'Leave out categories the user excluded from totals; default true unless categories are asked for',
      },
      currency: { type: 'string', description: '3 letters; default primary' },
      groupBy: { type: 'string', enum: [...GROUP_BY] },
      sort: { type: 'string', enum: [...SORTS] },
      limit: {
        type: 'integer',
        minimum: 0,
        maximum: 50,
        description: 'Movements to list (default 10, 0 = only totals)',
      },
    }),
    async run(ctx, input) {
      const filters = await readMovementFilters(deps, ctx, input);
      const groupBy = oneOf(input, 'groupBy', GROUP_BY, 'category');
      const sort = oneOf(input, 'sort', SORTS, 'date_desc');
      const limit =
        optionalNumber(input, 'limit', { min: 0, max: 50, integer: true }) ??
        10;
      const primary = (await healthReport(ctx, deps)).inputs.baseline.currency;
      const currency = filters.currency ?? primary;

      const rows = await deps.prisma.transaction.findMany({
        where: movementWhere(ctx.userId, filters),
        select: {
          id: true,
          type: true,
          amount: true,
          currency: true,
          txnDate: true,
          categoryId: true,
          category: { select: { parentId: true } },
          accountId: true,
          account: { select: { type: true } },
          isPending: true,
          inProcess: true,
          cancelledAt: true,
          source: true,
          balanceEffect: true,
          aliasName: true,
          merchantName: true,
          description: true,
          isPrivate: true,
          alias: {
            select: { displayName: true, isPrivate: true, isProtected: true },
          },
          transferTo: { select: { id: true } },
          transferFrom: { select: { id: true } },
        },
        orderBy: [{ txnDate: 'desc' }, { id: 'desc' }],
        take: MAX_ROWS,
      });

      const terms = filters.searchTerms.map((t) => ({
        term: t,
        n: normalizeName(t),
      }));
      const excludeTerms = filters.excludeSearchTerms.map(normalizeName);
      const otherCurrencies = new Map<string, number>();
      let privateSkipped = 0;
      const found: FoundMovement[] = [];
      for (const row of rows) {
        if (row.currency.toUpperCase() !== currency) {
          const c = row.currency.toUpperCase();
          otherCurrencies.set(c, (otherCurrencies.get(c) ?? 0) + 1);
          continue;
        }
        const hidden = !ctx.privacyUnlocked && isPrivateMovement(row);
        let term: string | null = null;
        if (terms.length || excludeTerms.length) {
          if (hidden) {
            privateSkipped++;
            continue;
          }
          const texts = [
            row.aliasName,
            row.alias?.displayName,
            row.merchantName,
            row.description,
          ]
            .filter((t): t is string => Boolean(t))
            .map(normalizeName);
          const has = (n: string) => n && texts.some((t) => t.includes(n));
          if (excludeTerms.some(has)) continue;
          if (terms.length) {
            term = terms.find((t) => has(t.n))?.term ?? null;
            if (term === null) continue;
          }
        }
        const effect =
          row.balanceEffect === null ? null : Number(row.balanceEffect);
        const day = row.txnDate.toISOString().slice(0, 10);
        found.push({
          id: row.id,
          type: row.type,
          status: row.cancelledAt
            ? 'cancelled'
            : row.isPending
              ? 'pending'
              : row.inProcess
                ? 'in_process'
                : 'confirmed',
          source: sourceOf(row.source),
          amount: Math.abs(Number(row.amount)),
          flow:
            row.type === 'income'
              ? 'in'
              : row.type === 'expense'
                ? 'out'
                : row.transferTo
                  ? 'in'
                  : row.transferFrom
                    ? 'out'
                    : effect !== null && effect >= 0
                      ? 'in'
                      : 'out',
          day,
          month: day.slice(0, 7),
          categoryId: row.categoryId,
          parentCategoryId: row.category?.parentId ?? row.categoryId,
          accountId: row.accountId,
          accountType: row.account.type,
          name: hidden ? null : movementName(row),
          hidden,
          term,
        });
      }

      const months =
        monthDiff(filters.from.slice(0, 7), filters.to.slice(0, 7)) + 1;
      const sum = (items: FoundMovement[], flow: 'in' | 'out') =>
        cents(
          items
            .filter((m) => m.flow === flow)
            .reduce((s, m) => s + m.amount, 0),
        );
      const moneyIn = sum(found, 'in');
      const moneyOut = sum(found, 'out');
      const byType = MOVEMENT_TYPES.filter((t) =>
        filters.types.includes(t),
      ).map((type) => {
        const items = found.filter((m) => m.type === type);
        const total = cents(items.reduce((s, m) => s + m.amount, 0));
        return {
          type,
          count: ctx.facts.number(items.length, 'count'),
          total: ctx.facts.money(total, currency),
          monthlyAverage: ctx.facts.money(total / months, currency),
        };
      });

      const groups = groupMovements(found, groupBy, filters).slice(
        0,
        MAX_GROUPS,
      );
      const sorted = sortMovements(found, sort).slice(0, limit);
      const blocks = movementBlocks(ctx, {
        currency,
        groupBy,
        groups,
        all: found,
        movements: sorted,
        filters,
        otherCurrencies: [...otherCurrencies.keys()].sort(),
      });

      return {
        data: {
          from: ctx.facts.date(filters.from),
          to: ctx.facts.date(filters.to),
          monthsCovered: ctx.facts.number(months, 'months'),
          includesCurrentMonth:
            filters.to.slice(0, 7) === ctx.today.slice(0, 7),
          currency,
          filters: {
            types: filters.types,
            statuses: filters.statuses,
            categories: filters.categories,
            excludedCategories: filters.excludedCategories,
            categorized: filters.categorized,
            accounts: filters.accounts,
            excludedAccounts: filters.excludedAccounts,
            accountTypes: filters.accountTypes,
            sources: filters.sources,
            searchTerms: filters.searchTerms.map((t) => safeName(t)),
            excludeSearchTerms: filters.excludeSearchTerms.map((t) =>
              safeName(t),
            ),
            minAmount:
              filters.minAmount === null
                ? null
                : ctx.facts.money(filters.minAmount, currency),
            maxAmount:
              filters.maxAmount === null
                ? null
                : ctx.facts.money(filters.maxAmount, currency),
            countedOnly: filters.countedOnly,
          },
          unmatched: filters.unmatched,
          totals: {
            count: ctx.facts.number(found.length, 'count'),
            moneyIn: ctx.facts.money(moneyIn, currency),
            moneyOut: ctx.facts.money(moneyOut, currency),
            net: ctx.facts.money(moneyIn - moneyOut, currency),
            monthlyAverageIn: ctx.facts.money(moneyIn / months, currency),
            monthlyAverageOut: ctx.facts.money(moneyOut / months, currency),
            byType,
          },
          groupBy,
          groups: groups.map((g) => ({
            ...(g.ref ? { ref: ctx.refs.ref(g.ref.kind, g.ref.id) } : {}),
            name: g.name,
            count: ctx.facts.number(g.items.length, 'count'),
            moneyIn: ctx.facts.money(sum(g.items, 'in'), currency, g.private),
            moneyOut: ctx.facts.money(sum(g.items, 'out'), currency, g.private),
          })),
          movements: sorted.map((m) => ({
            date: ctx.facts.date(m.day),
            name: m.hidden ? 'private' : (m.name ?? 'unnamed'),
            category: m.hidden
              ? 'private'
              : m.categoryId
                ? filters.categoryLabel(m.categoryId)
                : 'uncategorized',
            account: filters.accountLabel(m.accountId),
            type: m.type,
            status: m.status,
            flow: m.flow,
            amount: ctx.facts.money(m.amount, currency, m.hidden),
          })),
          notListed: ctx.facts.number(
            Math.max(0, found.length - sorted.length),
            'count',
          ),
          otherCurrencies: [...otherCurrencies].map(([c, n]) => ({
            currency: c,
            count: ctx.facts.number(n, 'count'),
          })),
          ...(privateSkipped
            ? { privateNotSearched: ctx.facts.number(privateSkipped, 'count') }
            : {}),
          ...(rows.length >= MAX_ROWS ? { truncated: true } : {}),
          note: 'Bank descriptions are searched but never shown; movements without a name the user gave show as unnamed. moneyIn/moneyOut are already totals: do not add them up yourself.',
          blocks: blocks.map((b) => b.id),
        },
        blocks,
      };
    },
  };
}

/**
 * The name a movement shows the model: the user's own name for it, its
 * automatic name, a manual movement's text or the merchant. Never a
 * synced movement's raw bank description.
 */
function movementName(row: {
  aliasName: string | null;
  alias: { displayName: string } | null;
  merchantName: string | null;
  description: string | null;
  source: string;
}): string | null {
  const typed = row.source === 'manual' ? row.description : null;
  const name =
    row.aliasName?.trim() ||
    row.alias?.displayName ||
    typed?.trim() ||
    row.merchantName?.trim();
  return name ? safeName(name) || null : null;
}

export interface MovementGroup {
  key: string;
  /** For the model: a name, a key like "income" or a month. */
  name: string;
  ref: { kind: 'k' | 'a'; id: string } | null;
  items: FoundMovement[];
  private: boolean;
}

/** Groups by the chosen field, the largest (in + out) first; months oldest first. */
export function groupMovements(
  found: FoundMovement[],
  groupBy: GroupBy,
  filters: {
    categoryLabel(id: string): string;
    accountLabel(id: string): string;
  },
): MovementGroup[] {
  if (groupBy === 'none') return [];
  const keyOf = (m: FoundMovement): string => {
    switch (groupBy) {
      case 'category':
        return m.hidden ? 'private' : (m.categoryId ?? 'uncategorized');
      case 'parent_category':
        return m.hidden ? 'private' : (m.parentCategoryId ?? 'uncategorized');
      case 'account':
        return m.accountId;
      case 'account_type':
        return m.accountType;
      case 'month':
        return m.month;
      case 'type':
        return m.type;
      case 'status':
        return m.status;
      case 'source':
        return m.source;
      case 'name':
        return m.hidden ? 'private' : m.name ? `name:${m.name}` : 'unnamed';
      case 'search_term':
        return m.term ? `name:${m.term}` : 'unnamed';
    }
  };
  const map = new Map<string, FoundMovement[]>();
  for (const m of found) {
    const k = keyOf(m);
    map.set(k, [...(map.get(k) ?? []), m]);
  }
  const special = new Set(['private', 'uncategorized', 'unnamed']);
  const groups = [...map].map(([key, items]): MovementGroup => {
    const isCategory = groupBy === 'category' || groupBy === 'parent_category';
    const ref =
      isCategory && !special.has(key)
        ? { kind: 'k' as const, id: key }
        : groupBy === 'account'
          ? { kind: 'a' as const, id: key }
          : null;
    const name = special.has(key)
      ? key
      : isCategory
        ? filters.categoryLabel(key)
        : groupBy === 'account'
          ? filters.accountLabel(key)
          : key.startsWith('name:')
            ? key.slice(5)
            : key;
    return { key, name, ref, items, private: key === 'private' };
  });
  if (groupBy === 'month')
    return groups.sort((a, b) => a.key.localeCompare(b.key));
  const size = (g: MovementGroup) => g.items.reduce((s, m) => s + m.amount, 0);
  return groups.sort((a, b) => size(b) - size(a));
}

function sortMovements(
  found: FoundMovement[],
  sort: (typeof SORTS)[number],
): FoundMovement[] {
  const copy = [...found];
  switch (sort) {
    case 'date_desc':
      return copy.sort((a, b) => b.day.localeCompare(a.day));
    case 'date_asc':
      return copy.sort((a, b) => a.day.localeCompare(b.day));
    case 'amount_desc':
      return copy.sort((a, b) => b.amount - a.amount);
    case 'amount_asc':
      return copy.sort((a, b) => a.amount - b.amount);
  }
}
