import { strict as assert } from 'node:assert';
import { describe, it } from 'node:test';

import { NEW_ENTRY_DATA_QUERY, CREATE_TRANSACTION_MUTATION } from '../new-entry/graphql';
import { UPDATE_TRANSACTION_MUTATION } from '../transaction-detail/api';
import { executeLocal, type LocalContext } from './local-graphql';
import { LOCAL_ROOTS, operationCoverage } from './roots';
import { MemoryStore } from './store';
import { pullChanges, type SyncTransport } from './engine';

const USER = 'user-1';

async function seeded(extra: { entity: string; id: string; version: number; data: Record<string, unknown> }[] = []) {
  const store = new MemoryStore();
  const rows = [
    ...extra,
    { entity: 'Account', id: 'acc', version: 1, data: { id: 'acc', userId: USER, type: 'debit', name: 'Nómina', currency: 'MXN', balanceCurrent: '1000.00', archived: false, metadata: { nickname: 'Nómina', last4: '6477' }, createdAt: '2026-01-01T00:00:00.000Z' } },
    { entity: 'Category', id: 'food', version: 1, data: { id: 'food', userId: null, name: 'Food', key: 'food', kind: 'expense', isDefault: true, createdAt: '2026-01-01T00:00:00.000Z' } },
    { entity: 'CategoryTranslation', id: 'food-es', version: 1, data: { id: 'food-es', categoryId: 'food', locale: 'es', name: 'Comida' } },
  ];
  const transport: SyncTransport = {
    pull: async () => ({ rows, tombstones: [], cursor: 'c', hasMore: false, entityIndex: 0, entityCount: 1 }),
    push: async () => [],
  };
  let n = 0;
  await pullChanges(store, transport, { now: () => new Date('2026-11-29T18:00:00Z'), uuid: () => `id-${++n}` });
  return store;
}

function context(store: MemoryStore): LocalContext {
  let n = 0;
  return {
    store,
    userId: USER,
    locale: 'es',
    today: '2026-11-29',
    now: new Date('2026-11-29T18:00:00Z'),
    uuid: () => `new-${++n}`,
    persisted: null,
    stale: new Set(),
  };
}

const HISTORY = `query H($filters: TransactionFilters) {
  transactions(first: 10, filters: $filters) { totalCount edges { node { id displayName amount txnDate account { name } category { name } } } pageInfo { hasNextPage endCursor } }
  accounts(first: 100) { edges { node { id balanceCurrent } } }
}`;

describe('offline GraphQL', () => {
  it('answers the new entry form and records an expense on the device', async () => {
    const store = await seeded();
    assert.equal(operationCoverage(NEW_ENTRY_DATA_QUERY).local, true);
    const data = await executeLocal(NEW_ENTRY_DATA_QUERY, {}, context(store), LOCAL_ROOTS);
    assert.equal(data.errors, undefined);
    assert.deepEqual((data.data?.categories as { name: string }[]).map((c) => c.name), ['Comida']);

    const created = await executeLocal(
      CREATE_TRANSACTION_MUTATION,
      { input: { accountId: 'acc', type: 'expense', amount: 120.5, currency: 'MXN', txnDate: '2026-11-29', merchantName: 'OXXO', categoryId: 'food' } },
      context(store),
      LOCAL_ROOTS,
    );
    assert.equal(created.errors, undefined);

    const list = await executeLocal(HISTORY, { filters: { categoryIds: ['food'] } }, context(store), LOCAL_ROOTS);
    assert.equal(list.errors, undefined);
    const tx = list.data?.transactions as { totalCount: number; edges: { node: Record<string, unknown> }[] };
    assert.equal(tx.totalCount, 1);
    assert.deepEqual(tx.edges[0]?.node, {
      id: 'new-1',
      displayName: 'OXXO',
      amount: 120.5,
      txnDate: '2026-11-29T00:00:00.000Z',
      account: { name: 'Nómina' },
      category: { name: 'Comida' },
    });
    const accounts = list.data?.accounts as { edges: { node: { balanceCurrent: number } }[] };
    assert.equal(accounts.edges[0]?.node.balanceCurrent, 879.5);
    assert.equal((await store.ops()).length, 1);
  });

  it('moves an expense to another account: out of one balance, into the other, with its currency', async () => {
    const store = await seeded([
      { entity: 'Account', id: 'usd', version: 1, data: { id: 'usd', userId: USER, type: 'debit', name: 'Dólares', currency: 'USD', balanceCurrent: '500.00', archived: false, metadata: null, createdAt: '2026-01-01T00:00:00.000Z' } },
    ]);
    await executeLocal(
      CREATE_TRANSACTION_MUTATION,
      { input: { accountId: 'acc', type: 'expense', amount: 100, currency: 'MXN', txnDate: '2026-11-29', merchantName: 'OXXO' } },
      context(store),
      LOCAL_ROOTS,
    );
    const moved = await executeLocal(UPDATE_TRANSACTION_MUTATION, { id: 'new-1', input: { accountId: 'usd' } }, context(store), LOCAL_ROOTS);
    assert.equal(moved.errors, undefined);

    const balances = Object.fromEntries((await store.list('Account')).map((a) => [a.id, Number(a.balanceCurrent)]));
    assert.deepEqual(balances, { acc: 1000, usd: 400 });
    const tx = await store.get('Transaction', 'new-1');
    assert.equal(tx?.accountId, 'usd');
    assert.equal(tx?.currency, 'USD');
  });

  it('serves root fields it has no resolver for from the last server answer', async () => {
    const store = await seeded();
    const ctx = { ...context(store), persisted: { debtSummary: { totalDebt: 10 } } };
    assert.equal(operationCoverage('query { debtSummary { totalDebt } }').local, false);
    const result = await executeLocal('query { debtSummary { totalDebt } accounts(first: 5) { totalCount } }', {}, ctx, LOCAL_ROOTS);
    assert.equal(result.errors, undefined);
    assert.deepEqual(result.stale, ['debtSummary']);
  });
});
