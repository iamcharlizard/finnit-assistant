import { strict as assert } from 'node:assert';
import { describe, it } from 'node:test';

import { analyticsQuery, PROJECTION_MONTHS } from '../analytics/request';
import { DASHBOARD_QUERY, dashboardVariables } from '../dashboard/request';
import { pullChanges, type SyncTransport } from './engine';
import { executeLocal, type LocalContext } from './local-graphql';
import { LOCAL_ROOTS, operationCoverage } from './roots';
import { MemoryStore } from './store';
import type { ServerRow } from './types';

const USER = 'user-1';
const NOW = new Date('2026-11-29T18:00:00Z');
const day = (d: string) => `${d}T00:00:00.000Z`;
const row = (entity: string, data: Record<string, unknown>): ServerRow => ({ entity, id: String(data.id), version: 1, data });

async function seeded(rows: ServerRow[]) {
  const store = new MemoryStore();
  const transport: SyncTransport = {
    pull: async () => ({ rows, tombstones: [], cursor: 'c', hasMore: false, entityIndex: 0, entityCount: 1 }),
    push: async () => [],
  };
  let seed = 0;
  await pullChanges(store, transport, { now: () => NOW, uuid: () => `seed-${++seed}` });
  return store;
}

let n = 0;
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
  assert.deepEqual(result.stale, []);
  return result.data as Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
}

const flow = (id: string, type: string, amount: number, date: string, extra: Record<string, unknown> = {}) =>
  row('Transaction', {
    id,
    userId: USER,
    accountId: 'acc',
    type,
    amount: String(amount),
    balanceEffect: type === 'income' ? amount : -amount,
    currency: 'MXN',
    txnDate: day(date),
    merchantName: `M ${id}`,
    categoryId: null,
    isPending: false,
    cancelledAt: null,
    source: 'manual',
    createdAt: day(date),
    ...extra,
  });

const rows = [
  row('Account', { id: 'acc', userId: USER, type: 'debit', name: 'Nómina', currency: 'MXN', balanceCurrent: '10000', archived: false, createdAt: day('2026-01-01') }),
  row('BankConnection', { id: 'bank', userId: USER, provider: 'syncfy', status: 'active', lastSyncedAt: '2026-11-29T12:00:00.000Z', syncPausedAt: null, createdAt: day('2026-06-01') }),
  row('LinkedAccount', { id: 'link', bankConnectionId: 'bank', accountId: 'acc', officialName: 'Débito', balance: '10000' }),
  flow('i-oct', 'income', 20000, '2026-10-15'),
  flow('e-oct', 'expense', 3000, '2026-10-05'),
  flow('e-oct-late', 'expense', 900, '2026-10-30'),
  flow('i-nov', 'income', 20000, '2026-11-15'),
  flow('e-nov', 'expense', 1500, '2026-11-05'),
  flow('e-nov-pending', 'expense', 700, '2026-11-20', { isPending: true }),
];

describe('offline dashboard and analytics', () => {
  it('answers the whole dashboard on the device', async () => {
    const store = await seeded(rows);
    assert.equal(operationCoverage(DASHBOARD_QUERY).local, true);
    const data = await run(store, DASHBOARD_QUERY, dashboardVariables('2026-11-29'));
    assert.equal(data.monthlyReport.totalExpenses, 1500);
    const flows = data.dailyCashFlow as { date: string; income: number; expenses: number }[];
    assert.equal(flows[0]?.date, '2026-10-01');
    assert.equal(flows.at(-1)?.date, '2026-11-29');
    assert.deepEqual(flows.find((d) => d.date === '2026-11-15'), { date: '2026-11-15', income: 20000, expenses: 0 });
    assert.ok(data.monthToDateComparison.expenses);
    assert.deepEqual(data.bankConnections, [{ status: 'active', lastSyncedAt: '2026-11-29T12:00:00.000Z', accounts: [{ accountId: 'acc' }] }]);
  });

  it('answers analytics on the device, with the cash flow projection', async () => {
    const store = await seeded(rows);
    const query = analyticsQuery({ year: 2026, month: 11 });
    assert.equal(operationCoverage(query).local, true);
    const data = await run(store, query, { monthsAhead: PROJECTION_MONTHS });
    const reports = Object.entries(data).filter(([key]) => /^m\d+$/.test(key)).map(([, r]) => r as { month: number; totalIncome: number });
    assert.deepEqual(reports.filter((r) => r.totalIncome > 0).map((r) => r.month), [10, 11]);
    // 2 months of data (since Oct 5): 20,000 income and 2,700 expenses a month.
    const projection = data.cashFlowProjection as { date: string; projectedBalance: number }[];
    assert.equal(projection.length, 6);
    assert.equal(projection[0]?.projectedBalance, 10000 + 20000 - 2700);
    assert.equal(projection[0]?.date.slice(0, 10), '2026-12-29');
  });
});
