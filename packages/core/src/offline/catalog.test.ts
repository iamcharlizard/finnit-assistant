import { strict as assert } from 'node:assert';
import { describe, it } from 'node:test';

import { CREATE_ALIAS_MUTATION, DELETE_ALIAS_MUTATION, PREVIEW_ALIAS_QUERY } from '../aliases/api';
import { ALIASES_QUERY } from '../aliases/request';
import { CREATE_CATEGORY_MUTATION, DELETE_CATEGORY_MUTATION, HIDE_CATEGORY_MUTATION, SHOW_CATEGORY_MUTATION, UPDATE_CATEGORY_MUTATION } from '../categories/api';
import { CATEGORIES_QUERY } from '../categories/request';
import { CONTACTS_QUERY, CREATE_CONTACT_MUTATION } from '../contacts/api';
import { CREATE_TRANSACTION_MUTATION } from '../new-entry/graphql';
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

const category = (id: string, name: string, extra: Record<string, unknown> = {}) =>
  row('Category', { id, userId: null, name, key: id, kind: 'expense', parentId: null, isDefault: true, createdAt: day('2026-01-01'), ...extra });
const movement = (id: string, merchantName: string | null, amount: number, extra: Record<string, unknown> = {}) =>
  row('Transaction', {
    id,
    userId: USER,
    accountId: 'acc',
    type: 'expense',
    amount: String(amount),
    balanceEffect: -amount,
    currency: 'MXN',
    txnDate: day('2026-11-10'),
    merchantName,
    description: null,
    categoryId: null,
    aliasId: null,
    aliasName: null,
    isPending: false,
    cancelledAt: null,
    source: 'imported',
    createdAt: day('2026-11-10'),
    ...extra,
  });

const rows = [
  row('Account', { id: 'acc', userId: USER, type: 'debit', name: 'Nómina', currency: 'MXN', balanceCurrent: '5000', createdAt: day('2026-01-01') }),
  category('food', 'Food'),
  category('cafe', 'Coffee', { parentId: 'food' }),
  category('transport', 'Transport'),
  row('CategoryTranslation', { id: 'food-es', categoryId: 'food', locale: 'es', name: 'Comida' }),
  movement('t1', 'STARBUCKS POLANCO', 85),
  movement('t2', 'Starbucks Roma', 60),
  movement('t3', 'UBER TRIP', 120, { categoryId: 'transport' }),
  // Private: the device has no bank text for it.
  movement('t4', null, 500, { privateHidden: true, isPrivate: true }),
  row('MerchantRule', { id: 'rule', userId: USER, pattern: 'OXXO', categoryId: 'food', hits: 3, updatedAt: day('2026-11-01') }),
];

describe('offline categories', () => {
  it('answers the categories screen and hides, shows, creates, renames and deletes on the device', async () => {
    const store = await seeded(rows);
    const variables = { from: day('2026-11-01'), to: '2026-11-30T23:59:59.999Z' };
    assert.equal(operationCoverage(CATEGORIES_QUERY).local, true);
    const before = await run(store, CATEGORIES_QUERY, variables);
    assert.deepEqual(before.categoryUsage, [{ categoryId: 'transport', transactionCount: 1 }]);

    await run(store, HIDE_CATEGORY_MUTATION, { id: 'food' });
    const hidden = await run(store, CATEGORIES_QUERY, variables);
    assert.deepEqual(
      hidden.categories.filter((c: { hidden: boolean }) => c.hidden).map((c: { id: string }) => c.id).sort(),
      ['cafe', 'food'],
    );
    await run(store, SHOW_CATEGORY_MUTATION, { id: 'cafe' });
    assert.equal((await run(store, CATEGORIES_QUERY, variables)).categories.some((c: { hidden: boolean }) => c.hidden), false);

    const created = await run(store, CREATE_CATEGORY_MUTATION, { input: { name: 'Mascotas', kind: 'expense' } });
    const refused = await executeLocal(CREATE_CATEGORY_MUTATION, { input: { name: 'comida' } }, context(store), LOCAL_ROOTS);
    assert.match(String(refused.errors?.[0]?.message), /already exists/);
    const id = created.createCategory.id as string;
    await run(store, UPDATE_CATEGORY_MUTATION, { id, input: { name: 'Perros' } });
    assert.ok((await run(store, CATEGORIES_QUERY, variables)).categories.some((c: { name: string }) => c.name === 'Perros'));
    await run(store, DELETE_CATEGORY_MUTATION, { id });
    assert.equal((await run(store, CATEGORIES_QUERY, variables)).categories.some((c: { id: string }) => c.id === id), false);
  });

  it('adds a contact once per name', async () => {
    const store = await seeded(rows);
    const first = await run(store, CREATE_CONTACT_MUTATION, { input: { name: '  Ana   López ' } });
    const again = await run(store, CREATE_CONTACT_MUTATION, { input: { name: 'ana lópez' } });
    assert.equal(again.createContact.id, first.createContact.id);
    assert.deepEqual((await run(store, CONTACTS_QUERY)).contacts.map((c: { name: string }) => c.name), ['Ana López']);
    assert.equal((await store.ops()).length, 1);
  });
});

describe('offline automatic names', () => {
  const aliasVariables = { monthFrom: day('2026-11-01'), monthTo: '2026-11-30T23:59:59.999Z', yearFrom: day('2026-01-01'), yearTo: '2026-11-29T23:59:59.999Z' };

  it('names the matching movements at once and takes them back when deleted', async () => {
    const store = await seeded(rows);
    assert.equal(operationCoverage(ALIASES_QUERY).local, true);
    const preview = await run(store, PREVIEW_ALIAS_QUERY, { input: { matchType: 'contains', pattern: 'starbucks', displayName: 'starbucks' } });
    assert.equal(preview.previewMerchantAlias.count, 2);

    await run(store, CREATE_ALIAS_MUTATION, {
      input: { matchType: 'contains', pattern: 'starbucks', displayName: 'Starbucks', categoryId: 'cafe', isPrivate: false, priority: 0, active: true },
    });
    for (const id of ['t1', 't2']) {
      const t = await store.get('Transaction', id);
      assert.deepEqual([t?.aliasId, t?.categoryId, t?.categorySource], ['new-1', 'cafe', 'rule']);
    }
    assert.equal((await store.get('Transaction', 't3'))?.aliasId, null);

    const screen = await run(store, ALIASES_QUERY, aliasVariables);
    const alias = screen.merchantAliases[0];
    assert.deepEqual([alias.displayName, alias.matchCount, alias.month], ['Starbucks', 2, { count: 2, total: 145, currency: 'MXN' }]);
    assert.deepEqual(screen.merchantRules.map((r: { pattern: string }) => r.pattern), ['OXXO']);

    await run(store, DELETE_ALIAS_MUTATION, { id: 'new-1' });
    assert.equal((await store.get('Transaction', 't1'))?.aliasId, null);
  });

  it('gives a new movement its automatic name and the merchant rule category', async () => {
    const store = await seeded(rows);
    await run(store, CREATE_ALIAS_MUTATION, { input: { matchType: 'starts_with', pattern: 'oxxo', displayName: 'Oxxo', active: true } });
    await run(store, CREATE_TRANSACTION_MUTATION, {
      input: { accountId: 'acc', type: 'expense', amount: 40, currency: 'MXN', txnDate: '2026-11-29', merchantName: 'Oxxo 123' },
    });
    const created = (await store.list('Transaction')).find((t) => t.merchantName === 'Oxxo 123');
    assert.deepEqual([created?.aliasId, created?.categoryId, created?.categorySource], ['new-1', 'food', 'rule']);
  });

  it("never lets a private rule (no text on the device) or a regex name movements here", async () => {
    const hidden = [
      ...rows,
      row('MerchantAlias', { id: 'secret', userId: USER, matchType: 'contains', pattern: null, displayName: 'Privado', isPrivate: true, isProtected: true, active: true, priority: 0, createdAt: day('2026-11-02') }),
      row('MerchantAlias', { id: 'rx', userId: USER, matchType: 'regex', pattern: '^uber', displayName: 'Uber', isPrivate: false, isProtected: false, active: true, priority: 9, createdAt: day('2026-11-03') }),
      movement('t5', 'FARMACIA', 30, { aliasId: 'secret' }),
    ];
    const store = await seeded(hidden);
    await run(store, CREATE_TRANSACTION_MUTATION, {
      input: { accountId: 'acc', type: 'expense', amount: 40, currency: 'MXN', txnDate: '2026-11-29', merchantName: 'UBER EATS' },
    });
    const created = (await store.list('Transaction')).find((t) => t.merchantName === 'UBER EATS');
    assert.equal(created?.aliasId ?? null, null);
    // An alias change recomputes names: the one the server gave stays.
    await run(store, CREATE_ALIAS_MUTATION, { input: { matchType: 'contains', pattern: 'starbucks', displayName: 'Café', active: true } });
    assert.equal((await store.get('Transaction', 't5'))?.aliasId, 'secret');
    assert.equal((await store.get('Transaction', 't3'))?.aliasId ?? null, null);
    // A regex preview goes to the server.
    const preview = await executeLocal(PREVIEW_ALIAS_QUERY, { input: { matchType: 'regex', pattern: '^uber', displayName: 'Uber' } }, context(store), LOCAL_ROOTS);
    assert.match(String(preview.errors?.[0]?.message), /OFFLINE_UNSUPPORTED/);
  });
});
