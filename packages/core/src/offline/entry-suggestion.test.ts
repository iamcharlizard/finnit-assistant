import { strict as assert } from 'node:assert';
import { describe, it } from 'node:test';

import { SUGGEST_ENTRY_FIELDS_QUERY } from '../new-entry/entry-suggestion';
import { SUGGEST_CATEGORY_QUERY } from '../new-entry/graphql';
import { pullChanges, type SyncTransport } from './engine';
import { executeLocal, type LocalContext } from './local-graphql';
import { LOCAL_ROOTS, operationCoverage } from './roots';
import { MemoryStore } from './store';
import type { ServerRow } from './types';

const USER = 'user-1';
const NOW = new Date('2026-12-06T18:00:00Z');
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

const context = (store: MemoryStore): LocalContext => ({
  store,
  userId: USER,
  locale: 'es',
  today: '2026-12-06',
  now: NOW,
  uuid: () => 'new',
  persisted: null,
  stale: new Set(),
});

const account = (id: string, extra: Record<string, unknown> = {}) =>
  row('Account', { id, userId: USER, type: 'debit', name: id, currency: 'MXN', balanceCurrent: '0', archived: false, createdAt: day('2026-01-01'), ...extra });
const category = (id: string) =>
  row('Category', { id, userId: null, name: id, key: id, kind: 'expense', parentId: null, isDefault: true, createdAt: day('2026-01-01') });
const movement = (id: string, merchantName: string, extra: Record<string, unknown> = {}) =>
  row('Transaction', {
    id,
    userId: USER,
    accountId: 'card',
    type: 'expense',
    amount: '219',
    balanceEffect: -219,
    currency: 'MXN',
    txnDate: day('2026-11-09'),
    merchantName,
    description: null,
    categoryId: 'streaming',
    categorySource: 'manual',
    aliasId: null,
    isPending: false,
    cancelledAt: null,
    source: 'manual',
    createdAt: day('2026-11-09'),
    ...extra,
  });
const netflix = row('RecurringExpense', {
  id: 'rec',
  userId: USER,
  name: 'Netflix',
  kind: 'subscription',
  trackingMode: 'manual',
  frequency: 'monthly',
  interval: 1,
  startDate: day('2026-10-09'),
  endDate: null,
  amount: '219.00',
  isVariableAmount: false,
  currency: 'MXN',
  accountId: 'card',
  categoryId: null,
  debtId: null,
  installmentsTotal: null,
  installmentsPaid: 0,
  active: true,
  nextDueDate: day('2026-12-09'),
  createdAt: day('2026-10-01'),
});

const rows = [
  account('card'),
  account('cash'),
  account('old', { archived: true }),
  category('streaming'),
  category('music'),
  movement('t1', 'Netflix'),
  movement('t2', 'NETFLIX', { accountId: 'cash', txnDate: day('2026-11-20') }),
  movement('t3', 'Netflix', { accountId: 'cash', txnDate: day('2026-10-09') }),
  movement('t4', 'Netflix', { accountId: 'old', txnDate: day('2026-12-01'), cancelledAt: day('2026-12-02') }),
  movement('t5', 'Spotify', { categoryId: 'music' }),
  netflix,
];

async function suggest(store: MemoryStore, input: Record<string, unknown>) {
  return executeLocal(SUGGEST_ENTRY_FIELDS_QUERY, { input: { type: 'expense', ...input } }, context(store), LOCAL_ROOTS);
}

describe('offline suggestEntryFields', () => {
  it('is answered on the device', () => {
    assert.equal(operationCoverage(SUGGEST_ENTRY_FIELDS_QUERY).local, true);
  });

  it("suggests the merchant's category, its usual account and the pending payment", async () => {
    const store = await seeded(rows);
    const result = await suggest(store, { name: 'Netflix', amount: 219, date: '2026-12-06' });
    assert.equal(result.errors, undefined);
    const data = result.data!.suggestEntryFields as Record<string, unknown>;
    assert.equal(data.categoryId, 'streaming');
    assert.equal(data.categorySource, 'history');
    assert.equal(data.accountId, 'cash');
    assert.equal(data.accountSource, 'history');
    const payment = data.payment as Record<string, unknown>;
    assert.equal(payment.expenseId, 'rec');
    assert.equal(payment.name, 'Netflix');
    assert.equal(String(payment.dueDate).slice(0, 10), '2026-12-09');
  });

  it('leaves the payment out for income and when the amount is far off', async () => {
    const store = await seeded(rows);
    const income = await suggest(store, { name: 'Netflix', type: 'income' });
    assert.equal((income.data!.suggestEntryFields as Record<string, unknown>).payment, null);
    const far = await suggest(store, { name: 'Netflix', amount: 5000 });
    assert.equal((far.data!.suggestEntryFields as Record<string, unknown>).payment, null);
  });

  it('leaves the AI to the server when nothing here gives a category', async () => {
    const store = await seeded(rows);
    const found = await suggest(store, { name: 'Netflix', useAi: true });
    assert.equal(found.errors, undefined);
    const unknown = await suggest(store, { name: 'Cinepolis', useAi: true });
    assert.match(String(unknown.errors?.[0]?.message), /OFFLINE_UNSUPPORTED/);
    const withoutAi = await suggest(store, { name: 'Cinepolis' });
    assert.equal((withoutAi.data!.suggestEntryFields as Record<string, unknown>).categoryId, null);
  });

  it('answers suggestCategoryForMerchant with the same chain', async () => {
    const store = await seeded([...rows, row('MerchantRule', { id: 'r1', userId: USER, pattern: 'SPOTIFY', categoryId: 'streaming', hits: 1, updatedAt: day('2026-11-01') })]);
    const result = await executeLocal(SUGGEST_CATEGORY_QUERY, { input: { merchantName: 'Spotify' } }, context(store), LOCAL_ROOTS);
    assert.equal((result.data!.suggestCategoryForMerchant as { id: string }).id, 'streaming');
  });
});
