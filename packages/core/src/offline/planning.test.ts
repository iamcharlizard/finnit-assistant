import { strict as assert } from 'node:assert';
import { describe, it } from 'node:test';

import { CREATE_BUDGET_MUTATION, DELETE_BUDGET_MUTATION, UPDATE_BUDGET_MUTATION } from '../budgets/api';
import { BUDGET_SUMMARY_QUERY, budgetsQuery } from '../budgets/request';
import { DASHBOARD_BUDGET_QUERY } from '../dashboard/request';
import { ADD_CONTRIBUTION_MUTATION, CREATE_GOAL_MUTATION, projectionsQuery, REMOVE_CONTRIBUTION_MUTATION } from '../goals/api';
import { GOALS_QUERY } from '../goals/request';
import { pullChanges, type SyncTransport } from './engine';
import { executeLocal, type LocalContext } from './local-graphql';
import { LOCAL_ROOTS, operationCoverage } from './roots';
import { MemoryStore } from './store';
import type { ServerRow } from './types';

const USER = 'user-1';
const NOW = new Date('2026-11-29T18:00:00Z');
const day = (d: string) => `${d}T00:00:00.000Z`;
const row = (entity: string, data: Record<string, unknown>): ServerRow => ({ entity, id: String(data.id), version: 1, data });

let n = 0;
async function seeded(rows: ServerRow[]) {
  n = 0;
  const store = new MemoryStore();
  const transport: SyncTransport = {
    pull: async () => ({ rows, tombstones: [], cursor: 'c', hasMore: false, entityIndex: 0, entityCount: 1 }),
    push: async () => [],
  };
  let seed = 0;
  await pullChanges(store, transport, { now: () => NOW, uuid: () => `seed-${++seed}` });
  return store;
}

const context = (store: MemoryStore): LocalContext => ({
  store,
  userId: USER,
  locale: 'es',
  today: '2026-11-29',
  now: NOW,
  uuid: () => `new-${++n}`,
  persisted: null,
  stale: new Set(),
});

async function run(store: MemoryStore, query: string, variables: Record<string, unknown> = {}) {
  const result = await executeLocal(query, variables, context(store), LOCAL_ROOTS);
  assert.equal(result.errors, undefined, result.errors?.map((e) => e.message).join('; '));
  return result.data as Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
}

const category = (id: string, name: string, parentId: string | null = null, extra: Record<string, unknown> = {}) =>
  row('Category', { id, userId: null, name, key: id, kind: 'expense', parentId, isDefault: true, createdAt: day('2026-01-01'), ...extra });
const expense = (id: string, amount: number, date: string, categoryId: string | null, extra: Record<string, unknown> = {}) =>
  row('Transaction', {
    id,
    userId: USER,
    accountId: 'acc',
    type: 'expense',
    amount: String(amount),
    balanceEffect: -amount,
    currency: 'MXN',
    txnDate: day(date),
    categoryId,
    isPending: false,
    cancelledAt: null,
    source: 'manual',
    createdAt: day(date),
    ...extra,
  });

const rows = [
  row('Account', { id: 'acc', userId: USER, type: 'debit', name: 'Nómina', currency: 'MXN', balanceCurrent: '5000', createdAt: day('2026-01-01') }),
  category('food', 'Food'),
  category('restaurants', 'Restaurants', 'food'),
  category('home', 'Home'),
  category('hidden-totals', 'Reembolsos', null, { userId: USER, isDefault: false, excludeFromTotals: true }),
  row('CategoryTranslation', { id: 'food-es', categoryId: 'food', locale: 'es', name: 'Comida' }),
  expense('t1', 300, '2026-11-03', 'food'),
  expense('t2', 200, '2026-11-10', 'restaurants'),
  expense('t3', 1000, '2026-11-12', 'home'),
  // Left out: pending, cancelled, another month, a category out of the totals.
  expense('t4', 50, '2026-11-15', 'food', { isPending: true }),
  expense('t5', 70, '2026-11-15', 'food', { cancelledAt: day('2026-11-16') }),
  expense('t6', 80, '2026-10-31', 'food'),
  expense('t7', 90, '2026-11-20', 'hidden-totals'),
  row('Transaction', { id: 'i1', userId: USER, accountId: 'acc', type: 'income', amount: '9000', txnDate: day('2026-11-01'), isPending: false, cancelledAt: null, createdAt: day('2026-11-01') }),
];

describe('offline budgets', () => {
  it('creates a budget and shows its usage, the month report and the dashboard card on the device', async () => {
    const store = await seeded(rows);
    const month = { year: 2026, month: 11 };
    assert.equal(operationCoverage(budgetsQuery(month)).local, true);
    assert.equal(operationCoverage(DASHBOARD_BUDGET_QUERY).local, true);

    await run(store, CREATE_BUDGET_MUTATION, {
      input: { year: 2026, month: 11, currency: 'MXN', amountTotal: 2000, categories: [{ categoryId: 'food', capAmount: 400 }] },
    });
    const screen = await run(store, budgetsQuery(month));
    assert.deepEqual(screen.budgets.map((b: { month: number; amountTotal: number }) => [b.month, b.amountTotal]), [[11, 2000]]);
    assert.equal(screen.r0.totalExpenses, 1500);
    assert.equal(screen.r0.totalIncome, 9000);
    assert.equal(screen.r1.totalExpenses, 80);
    assert.deepEqual(
      screen.r0.categoryBreakdown.map((c: { categoryName: string; amount: number }) => [c.categoryName, c.amount]),
      [
        ['Comida', 300],
        ['Restaurants', 200],
        ['Home', 1000],
      ],
    );

    const summary = await run(store, BUDGET_SUMMARY_QUERY, { year: 2026, month: 11 });
    // The cap on Comida counts Restaurantes too.
    assert.deepEqual(summary.budgetSummary.categoryUsage, [{ categoryId: 'food', budgeted: 400, spent: 500, remaining: -100, percentage: 125 }]);
    assert.equal(summary.budgetSummary.totalSpent, 1500);

    const refused = await executeLocal(
      CREATE_BUDGET_MUTATION,
      { input: { year: 2026, month: 11, currency: 'MXN', categories: [] } },
      context(store),
      LOCAL_ROOTS,
    );
    assert.match(String(refused.errors?.[0]?.message), /already exists/);

    const id = screen.budgets[0].id as string;
    await run(store, UPDATE_BUDGET_MUTATION, { id, input: { categories: [{ categoryId: 'home', capAmount: 900 }] } });
    const updated = await run(store, BUDGET_SUMMARY_QUERY, { year: 2026, month: 11 });
    assert.deepEqual(
      updated.budgetSummary.categoryUsage.map((u: { categoryId: string; spent: number }) => [u.categoryId, u.spent]),
      [['home', 1000]],
    );
    assert.equal((await run(store, budgetsQuery(month))).budgets[0].amountTotal, 2000);

    await run(store, DELETE_BUDGET_MUTATION, { id });
    assert.deepEqual((await run(store, budgetsQuery(month))).budgets, []);
    assert.deepEqual(await store.list('BUDGET_CATEGORY'), []);
  });
});

describe('offline goals', () => {
  it('creates a goal with its first contribution, projects it and removes the contribution', async () => {
    const store = await seeded(rows);
    assert.equal(operationCoverage(GOALS_QUERY).local, true);
    const created = await run(store, CREATE_GOAL_MUTATION, { input: { name: 'Viaje', targetAmount: 12000, currency: 'MXN', dueDate: '2027-11-29' } });
    const goalId = created.createGoal.id as string;
    await run(store, ADD_CONTRIBUTION_MUTATION, { input: { goalId, amount: 3000, date: '2026-11-29' } });

    const list = await run(store, GOALS_QUERY);
    assert.deepEqual(list.goals.map((g: { name: string; currentAmount: number }) => [g.name, g.currentAmount]), [['Viaje', 3000]]);
    assert.equal(list.goalRecommendations.recommendedMonthlyContribution, 750);

    const detail = await run(store, projectionsQuery(1, true), { g0: goalId, detail: goalId });
    // 3,000 in the last 3 months → 1,000 a month → 9 months for the 9,000 left.
    assert.deepEqual(detail.p0, { goalId, monthlyContribution: 1000, monthsRemaining: 9, completionDate: day('2027-08-29') });
    const contributionId = detail.contributions[0].id as string;

    await run(store, REMOVE_CONTRIBUTION_MUTATION, { id: contributionId });
    assert.equal((await run(store, GOALS_QUERY)).goals[0].currentAmount, 0);
    const ops = await store.ops();
    // The contribution waits for the goal made on the device.
    assert.deepEqual(ops.map((op) => [op.entity, op.kind]), [
      ['Goal', 'create'],
      ['Goal', 'addContribution'],
      ['GoalContribution', 'delete'],
    ]);
    assert.ok(ops[1]?.dependsOn.includes(goalId));
  });
});
