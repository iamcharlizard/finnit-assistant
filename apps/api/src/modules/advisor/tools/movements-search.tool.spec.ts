import { FactRegistry, RefRegistry, ToolInputError } from '../facts';
import { periodRange } from './movement-filters';
import { movementsSearchTool } from './movements-search.tool';
import { closestNames, matchName, normalizeName } from './name-match';
import type { ToolContext, ToolDeps } from './tool.types';

const categories = [
  {
    id: 'cat-transfer',
    parentId: null,
    name: 'Transfers (untracked)',
    translations: [{ locale: 'es', name: 'Transferencias (sin seguimiento)' }],
  },
  {
    id: 'cat-food',
    parentId: null,
    name: 'Food',
    translations: [{ locale: 'es', name: 'Comida' }],
  },
  {
    id: 'cat-restaurants',
    parentId: 'cat-food',
    name: 'Restaurants',
    translations: [{ locale: 'es', name: 'Restaurantes' }],
  },
  {
    id: 'cat-salary',
    parentId: null,
    name: 'Salary',
    translations: [{ locale: 'es', name: 'Sueldo' }],
  },
];

const accounts = [
  { id: 'acc-explora', name: 'BancaNet Personal Explora Banamex **0371' },
  { id: 'acc-debit', name: 'Débito Nómina' },
];

function row(over: Record<string, unknown>) {
  return {
    id: 'tx',
    type: 'expense',
    amount: 100,
    currency: 'MXN',
    txnDate: new Date('2026-12-02T00:00:00.000Z'),
    categoryId: 'cat-food',
    category: { parentId: null },
    accountId: 'acc-explora',
    account: { type: 'credit' },
    isPending: false,
    inProcess: false,
    cancelledAt: null,
    source: 'imported',
    balanceEffect: null,
    aliasName: null,
    merchantName: null,
    description: null,
    isPrivate: false,
    alias: null,
    transferTo: null,
    transferFrom: null,
    ...over,
  };
}

function setup(rows: unknown[], over: Partial<ToolContext> = {}) {
  const prisma = {
    transaction: { findMany: jest.fn().mockResolvedValue(rows) },
    category: { findMany: jest.fn().mockResolvedValue(categories) },
    account: { findMany: jest.fn().mockResolvedValue(accounts) },
  };
  const deps = {
    prisma,
    health: {
      compute: jest
        .fn()
        .mockResolvedValue({ inputs: { baseline: { currency: 'MXN' } } }),
    },
  } as unknown as ToolDeps;
  const ctx: ToolContext = {
    userId: 'u1',
    locale: 'es',
    today: '2026-12-21',
    privacyUnlocked: false,
    conversationId: 'c1',
    messageId: 'm1',
    facts: new FactRegistry(),
    refs: new RefRegistry(),
    answers: new Map(),
    signal: new AbortController().signal,
    memo: (_key, load) => load(),
    ...over,
  };
  const tool = movementsSearchTool(deps);
  const where = () =>
    JSON.parse(
      JSON.stringify(prisma.transaction.findMany.mock.calls[0][0].where),
    );
  return { tool, ctx, prisma, where };
}

/** The raw value of a fact the tool returned. */
const value = (ctx: ToolContext, ref: unknown) =>
  ctx.facts.all()[(ref as { f: string }).f];

describe('name matching', () => {
  const items = categories.map((c) => ({
    id: c.id,
    names: [c.translations[0].name, c.name],
  }));

  it('ignores case, accents and punctuation', () => {
    expect(normalizeName('  Transferencias (SIN seguimiento) ')).toBe(
      'transferencias sin seguimiento',
    );
    expect(matchName('transferencias sin seguimiento', items)).toEqual({
      query: 'transferencias sin seguimiento',
      ids: ['cat-transfer'],
      how: 'exact',
    });
    expect(matchName('sueldó', items).ids).toEqual(['cat-salary']);
  });

  it('falls back to part of the name, then to its words', () => {
    expect(matchName('transferencias', items)).toMatchObject({
      ids: ['cat-transfer'],
      how: 'partial',
    });
    expect(
      matchName('las transferencias sin seguimiento por favor', items),
    ).toMatchObject({ ids: ['cat-transfer'], how: 'partial' });
    expect(matchName('seguimiento transfer', items)).toMatchObject({
      ids: ['cat-transfer'],
      how: 'words',
    });
    expect(matchName('gasolina', items)).toMatchObject({
      ids: [],
      how: 'none',
    });
  });

  it('suggests names sharing words', () => {
    expect(closestNames('transferencias a mi mamá', items)).toEqual([
      'Transferencias (sin seguimiento)',
    ]);
  });
});

describe('periodRange', () => {
  it('covers whole months back and never passes today', () => {
    expect(periodRange('2026-12-21', 'this_month')).toEqual({
      from: '2026-12-01',
      to: '2026-12-21',
    });
    expect(periodRange('2026-12-21', 'last_month')).toEqual({
      from: '2026-11-01',
      to: '2026-11-30',
    });
    expect(periodRange('2026-03-10', 'last_3_months')).toEqual({
      from: '2026-01-01',
      to: '2026-03-10',
    });
    expect(periodRange('2026-12-21', 'last_year')).toEqual({
      from: '2025-01-01',
      to: '2025-12-31',
    });
  });
});

describe('search_movements', () => {
  it('filters by card and leaves out categories by the name the user said', async () => {
    const { tool, ctx, where } = setup([
      row({ id: 't1', amount: 1000 }),
      row({
        id: 't2',
        amount: 250.5,
        categoryId: 'cat-restaurants',
        category: { parentId: 'cat-food' },
      }),
    ]);
    const out = await tool.run(ctx, {
      accountNames: ['la Explora'],
      excludeCategoryNames: ['Transferencias sin seguimiento'],
      types: ['expense'],
      period: 'last_3_months',
    });

    const w = where();
    expect(w.type).toEqual({ in: ['expense'] });
    expect(w.txnDate).toEqual({
      gte: '2026-10-01T00:00:00.000Z',
      lt: '2026-12-22T00:00:00.000Z',
    });
    expect(w.AND).toEqual(
      expect.arrayContaining([
        { accountId: { in: ['acc-explora'] } },
        {
          OR: [
            { categoryId: null },
            { categoryId: { notIn: ['cat-transfer'] } },
          ],
        },
      ]),
    );
    const data = out.data as Record<string, any>;
    expect(data.filters.accounts).toEqual([
      { ref: 'a1', name: 'BancaNet Personal Explora Banamex **…' },
    ]);
    expect(data.filters.excludedCategories).toEqual([
      { ref: 'k1', name: 'Transferencias (sin seguimiento)' },
    ]);
    expect(value(ctx, data.totals.moneyOut)).toMatchObject({ amount: 1250.5 });
    expect(value(ctx, data.monthsCovered)).toMatchObject({ value: 3 });
    expect(out.blocks?.[0]).toMatchObject({
      kind: 'table',
      title: { key: 'advisor.blocks.titles.movementsSummary' },
      note: {
        key: 'advisor.blocks.notes.excludedCategories',
        values: { categories: 'Transferencias (sin seguimiento)' },
      },
    });
  });

  it('asking for a category takes its subcategories and the ones left out of sums', async () => {
    const { tool, ctx, where } = setup([]);
    await tool.run(ctx, { categoryNames: ['comida'] });
    const w = where();
    expect(w.AND).toContainEqual({
      categoryId: { in: ['cat-food', 'cat-restaurants'] },
    });
    // countedInTotalsWhere() is not applied when categories are asked for.
    expect(JSON.stringify(w)).not.toContain('excludeFromTotals');
  });

  it('defaults to income and expenses that count, and applies statuses', async () => {
    const { tool, ctx, where } = setup([]);
    await tool.run(ctx, { statuses: ['pending', 'cancelled'] });
    const w = where();
    expect(w.type).toEqual({ in: ['income', 'expense'] });
    expect(w.AND[0]).toEqual({
      OR: [
        { isPending: true, cancelledAt: null },
        { cancelledAt: { not: null } },
      ],
    });
    expect(JSON.stringify(w)).toContain('excludeFromTotals');
  });

  it('reports names it could not find, with suggestions, instead of failing', async () => {
    const { tool, ctx } = setup([]);
    const out = await tool.run(ctx, {
      excludeCategoryNames: ['transfers a mamá'],
    });
    expect(out.data.unmatched).toEqual([
      {
        kind: 'category',
        name: 'transfers a mamá',
        suggestions: ['Transferencias (sin seguimiento)'],
      },
    ]);
  });

  it('groups income by search term without showing bank text, skipping private movements', async () => {
    const { tool, ctx } = setup([
      row({
        id: 'i1',
        type: 'income',
        amount: 30000,
        description: 'SPEI ORBE SA DE CV 0099887766',
        categoryId: 'cat-salary',
      }),
      row({
        id: 'i2',
        type: 'income',
        amount: 30000,
        description: 'SPEI ÓRBE SA',
        categoryId: 'cat-salary',
      }),
      row({
        id: 'i3',
        type: 'income',
        amount: 70000,
        merchantName: 'Howdy Payroll',
        categoryId: 'cat-salary',
      }),
      row({
        id: 'i4',
        type: 'income',
        amount: 5000,
        description: 'Orbe bono',
        isPrivate: true,
      }),
      row({ id: 'i5', type: 'income', amount: 1500, description: 'Otro' }),
      row({
        id: 'u1',
        type: 'income',
        amount: 4000,
        currency: 'USD',
        merchantName: 'Howdy',
      }),
    ]);
    const out = await tool.run(ctx, {
      types: ['income'],
      searchTerms: ['Orbe', 'Howdy'],
      groupBy: 'search_term',
    });
    const data = out.data as Record<string, any>;
    expect(
      data.groups.map((g: any) => [g.name, value(ctx, g.moneyIn)]),
    ).toEqual([
      ['Howdy', expect.objectContaining({ amount: 70000 })],
      ['Orbe', expect.objectContaining({ amount: 60000 })],
    ]);
    expect(value(ctx, data.privateNotSearched)).toMatchObject({ value: 1 });
    expect(data.otherCurrencies).toEqual([
      { currency: 'USD', count: expect.anything() },
    ]);
    const names = data.movements.map((m: any) => m.name);
    expect(names).toEqual(['unnamed', 'unnamed', 'Howdy Payroll']);
    expect(JSON.stringify(out)).not.toContain('SPEI');
  });

  it('reads another currency when asked', async () => {
    const { tool, ctx } = setup([
      row({ id: 'u1', type: 'income', amount: 4000, currency: 'USD' }),
      row({ id: 'm1', type: 'income', amount: 9000 }),
    ]);
    const out = await tool.run(ctx, {
      currency: 'usd',
      groupBy: 'none',
      limit: 0,
    });
    const data = out.data as Record<string, any>;
    expect(data.currency).toBe('USD');
    expect(value(ctx, data.totals.moneyIn)).toMatchObject({
      amount: 4000,
      currency: 'USD',
    });
    expect(out.blocks).toEqual([]);
  });

  it('splits transfers by direction and lists the largest first', async () => {
    const { tool, ctx } = setup([
      row({
        id: 'a',
        type: 'transfer',
        amount: 500,
        transferFrom: { id: 'x' },
      }),
      row({ id: 'b', type: 'transfer', amount: 2000, transferTo: { id: 'y' } }),
    ]);
    const out = await tool.run(ctx, {
      types: ['transfer'],
      groupBy: 'type',
      sort: 'amount_desc',
    });
    const data = out.data as Record<string, any>;
    expect(value(ctx, data.totals.moneyIn)).toMatchObject({ amount: 2000 });
    expect(value(ctx, data.totals.moneyOut)).toMatchObject({ amount: 500 });
    expect(data.movements.map((m: any) => m.flow)).toEqual(['in', 'out']);
  });

  it('refuses ranges over 24 months and unknown values', async () => {
    const { tool, ctx } = setup([]);
    await expect(
      tool.run(ctx, { from: '2024-01-01', to: '2026-12-01' }),
    ).rejects.toThrow(ToolInputError);
    await expect(tool.run(ctx, { types: ['refund'] })).rejects.toThrow(
      ToolInputError,
    );
  });
});
