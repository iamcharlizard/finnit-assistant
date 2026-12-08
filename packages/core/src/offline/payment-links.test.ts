import { strict as assert } from 'node:assert';
import { describe, it } from 'node:test';

import { TRANSACTIONS_PAGE_QUERY } from '../history/view';
import { TRANSACTION_DETAIL_QUERY } from '../transaction-detail/types';
import { pullChanges, type SyncTransport } from './engine';
import { executeLocal, type LocalContext } from './local-graphql';
import { LOCAL_ROOTS, operationCoverage } from './roots';
import { MemoryStore } from './store';
import type { ServerRow } from './types';

const USER = 'user-1';
const NOW = new Date('2026-12-08T18:00:00Z');
const day = (d: string) => `${d}T00:00:00.000Z`;
const row = (entity: string, data: Record<string, unknown>): ServerRow => ({
  entity,
  id: String(data.id),
  version: 1,
  data,
});

async function seeded(rows: ServerRow[]) {
  const store = new MemoryStore();
  const transport: SyncTransport = {
    pull: async () => ({
      rows,
      tombstones: [],
      cursor: 'c',
      hasMore: false,
      entityIndex: 0,
      entityCount: 1,
    }),
    push: async () => [],
  };
  let seed = 0;
  await pullChanges(store, transport, {
    now: () => NOW,
    uuid: () => `seed-${++seed}`,
  });
  return store;
}

const context = (store: MemoryStore): LocalContext => ({
  store,
  userId: USER,
  locale: 'es',
  today: '2026-12-08',
  now: NOW,
  uuid: () => 'new',
  persisted: null,
  stale: new Set(),
});

async function run(
  store: MemoryStore,
  query: string,
  variables: Record<string, unknown> = {},
) {
  const result = await executeLocal(
    query,
    variables,
    context(store),
    LOCAL_ROOTS,
  );
  assert.equal(
    result.errors,
    undefined,
    result.errors?.map((e) => e.message).join('; '),
  );
  return result.data as Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
}

const expense = (id: string, date: string) =>
  row('Transaction', {
    id,
    userId: USER,
    accountId: 'card',
    type: 'expense',
    amount: '100',
    balanceEffect: -100,
    currency: 'MXN',
    txnDate: day(date),
    merchantName: `M ${id}`,
    isPending: false,
    cancelledAt: null,
    source: 'manual',
    createdAt: day(date),
  });

const rows = [
  row('Account', {
    id: 'card',
    userId: USER,
    type: 'credit',
    name: 'Explora',
    currency: 'MXN',
    balanceCurrent: '-400',
    archived: false,
    createdAt: day('2026-01-01'),
  }),
  expense('spotify', '2026-12-01'),
  expense('car', '2026-12-02'),
  expense('tv', '2026-12-03'),
  expense('plain', '2026-12-04'),
  row('RecurringExpense', {
    id: 're-spotify',
    userId: USER,
    name: 'Spotify',
    amount: '100',
    currency: 'MXN',
    debtId: null,
    createdAt: day('2026-01-01'),
  }),
  row('RecurringOccurrence', {
    id: 'occ-spotify',
    recurringExpenseId: 're-spotify',
    dueDate: day('2026-12-01'),
    status: 'paid',
    transactionId: 'spotify',
  }),
  row('Debt', {
    id: 'loan',
    userId: USER,
    name: 'Auto',
    kind: 'loan',
    loanType: 'institutional',
    status: 'active',
    createdAt: day('2026-01-01'),
  }),
  row('DebtPayment', {
    id: 'pay-car',
    debtId: 'loan',
    transactionId: 'car',
    amount: '100',
    date: day('2026-12-02'),
  }),
  row('Debt', {
    id: 'plan',
    userId: USER,
    name: 'Tele',
    kind: 'loan',
    loanType: 'card_installments',
    linkedAccountId: 'card',
    status: 'active',
    purchaseTransactionId: 'tv',
    reversalTransactionId: null,
    createdAt: day('2026-01-01'),
  }),
];

describe('offline: what a movement pays', () => {
  it('answers paymentLink on every list row', async () => {
    const store = await seeded(rows);
    assert.equal(operationCoverage(TRANSACTIONS_PAGE_QUERY).local, true);
    const data = await run(store, TRANSACTIONS_PAGE_QUERY, { first: 10 });
    const links = Object.fromEntries(
      data.transactions.edges.map(
        (e: { node: { id: string; paymentLink: string | null } }) => [
          e.node.id,
          e.node.paymentLink,
        ],
      ),
    );
    assert.deepEqual(links, {
      spotify: 'recurring',
      car: 'loan',
      tv: 'installments',
      plain: null,
    });
  });

  it('gives the detail its recurring payment and its whole purchase', async () => {
    const store = await seeded(rows);
    const spotify = await run(store, TRANSACTION_DETAIL_QUERY, {
      id: 'spotify',
    });
    assert.deepEqual(spotify.transaction.recurringPayment, {
      occurrenceId: 'occ-spotify',
      recurringExpenseId: 're-spotify',
      name: 'Spotify',
      dueDate: day('2026-12-01'),
    });
    const tv = await run(store, TRANSACTION_DETAIL_QUERY, { id: 'tv' });
    assert.deepEqual(tv.transaction.installmentsPurchaseOf, {
      debtId: 'plan',
      debtName: 'Tele',
    });
    assert.equal(tv.transaction.recurringPayment, null);
  });
});
