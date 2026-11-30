import { strict as assert } from 'node:assert';
import { describe, it } from 'node:test';

import { ACCOUNT_DETAIL_QUERY, CARD_SUMMARY_QUERY, OVERVIEW_QUERY } from '../accounts/request';
import { CARD_PERIODS_QUERY } from '../accounts/card-period';
import { HISTORY_QUERY, historyVariables } from '../history/request';
import { RESOLVE_TRANSFER_SUGGESTION_MUTATION } from '../transfers/suggestions';
import { SET_CREDIT_CARD_TERMS_MUTATION } from '../accounts/api';
import { DELETE_TRANSACTION_MUTATION } from '../transaction-detail/api';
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

const movement = (id: string, accountId: string, type: string, amount: number, date: string, extra: Record<string, unknown> = {}) =>
  row('Transaction', {
    id,
    userId: USER,
    accountId,
    type,
    amount: String(amount),
    balanceEffect: type === 'income' ? amount : -amount,
    currency: 'MXN',
    txnDate: day(date),
    merchantName: `M ${id}`,
    isPending: false,
    cancelledAt: null,
    source: 'imported',
    createdAt: day(date),
    ...extra,
  });

const rows = [
  row('Account', { id: 'debit', userId: USER, type: 'debit', name: 'Nómina', currency: 'MXN', balanceCurrent: '9000', archived: false, createdAt: day('2026-01-01') }),
  row('Account', { id: 'card', userId: USER, type: 'credit', name: 'Oro', currency: 'MXN', balanceCurrent: '-1500', archived: false, createdAt: day('2026-01-01') }),
  row('CreditCardTerms', { id: 'card', accountId: 'card', statementDay: 20, paymentDueDay: 10, interestRateAnnual: '60' }),
  // Cycle Oct 21 – Nov 20: 1,500 spent, nothing paid yet (due Dec 10).
  movement('c1', 'card', 'expense', 1000, '2026-11-02'),
  movement('c2', 'card', 'expense', 500, '2026-11-15'),
  movement('out', 'debit', 'expense', 1000, '2026-11-25', { merchantName: 'SPEI ENVIADO 123456' }),
  row('TransferSuggestion', {
    id: 'sug',
    userId: USER,
    transactionId: 'out',
    counterpartTransactionId: null,
    counterpartAccountId: 'card',
    reason: 'text',
    status: 'pending',
    createdAt: day('2026-11-25'),
  }),
];

describe('offline cards, balances and transfer suggestions', () => {
  it('works out the card cycles and its credit usage on the device', async () => {
    const store = await seeded(rows);
    assert.equal(operationCoverage(CARD_PERIODS_QUERY).local, true);
    const periods = await run(store, CARD_PERIODS_QUERY, { accountId: 'card', first: 2 });
    const [running, closed] = periods.creditCardPeriods.edges.map((e: { node: Record<string, unknown> }) => e.node);
    assert.equal(running.statementDate, day('2026-12-20'));
    assert.equal(closed.statementDate, day('2026-11-20'));
    assert.equal(closed.balanceAtStatement, 1500);
    assert.equal(closed.paymentDueDate, day('2026-12-10'));
    assert.equal(closed.remaining, 1500);

    const summary = await run(store, CARD_SUMMARY_QUERY, { accountId: 'card', year: 2026, month: 11 });
    assert.equal(summary.creditUsage.plans, 0);
    assert.equal(summary.cardMonthSummary.statement, null);
  });

  it("answers an account's detail with its balance day by day", async () => {
    const store = await seeded(rows);
    const variables = {
      accountId: 'card',
      recent: 30,
      from: day('2026-11-29'),
      to: '2026-12-29T23:59:59.999Z',
      historyFrom: day('2026-11-14'),
      historyTo: '2026-11-29T23:59:59.999Z',
    };
    assert.equal(operationCoverage(ACCOUNT_DETAIL_QUERY).local, true);
    const detail = await run(store, ACCOUNT_DETAIL_QUERY, variables);
    const days = detail.accountBalanceHistory.days as { date: string; openingBalance: number; closingBalance: number }[];
    assert.equal(days[0]?.date, day('2026-11-29'));
    assert.equal(days[0]?.closingBalance, -1500);
    const nov15 = days.find((d) => d.date === day('2026-11-15'));
    assert.deepEqual([nov15?.openingBalance, nov15?.closingBalance], [-1000, -1500]);

    const overview = await run(store, OVERVIEW_QUERY, { recent: 30, historyFrom: day('2026-11-28'), historyTo: '2026-11-29T23:59:59.999Z' });
    assert.equal(overview.accountsBalanceHistory.days.length, 2);
  });

  it('lists transfer suggestions in the history and resolves one offline', async () => {
    const store = await seeded(rows);
    const variables = historyVariables({ month: 'all' } as never);
    assert.equal(operationCoverage(HISTORY_QUERY).local, true);
    const history = await run(store, HISTORY_QUERY, variables);
    const [suggestion] = history.transferSuggestions.edges.map((e: { node: Record<string, any> }) => e.node); // eslint-disable-line @typescript-eslint/no-explicit-any
    assert.equal(suggestion.suggestedPattern, 'SPEI ENVIADO');
    assert.equal(suggestion.counterpartAccountId, 'card');

    await run(store, RESOLVE_TRANSFER_SUGGESTION_MUTATION, { id: 'sug', input: { action: 'to_account', accountId: 'card' } });
    const after = await run(store, HISTORY_QUERY, variables);
    assert.equal(after.transferSuggestions.edges.length, 0);
    const [op] = await store.ops();
    assert.deepEqual([op?.entity, op?.kind], ['TransferSuggestion', 'resolve']);
  });

  it("saves a card's cut-off and due day on the device", async () => {
    const store = await seeded([row('Account', { id: 'new-card', userId: USER, type: 'credit', name: 'Nueva', currency: 'MXN', balanceCurrent: '0', archived: false, createdAt: day('2026-11-01') })]);
    assert.equal(operationCoverage(SET_CREDIT_CARD_TERMS_MUTATION).local, true);
    await run(store, SET_CREDIT_CARD_TERMS_MUTATION, { accountId: 'new-card', input: { statementDay: 5, paymentDueDay: 25 } });
    const periods = await run(store, CARD_PERIODS_QUERY, { accountId: 'new-card', first: 1 });
    assert.equal(periods.creditCardPeriods.edges.length, 1);
    const [op] = await store.ops();
    assert.deepEqual([op?.entity, op?.kind], ['CreditCardTerms', 'set']);
  });

  it('goes on after the last row shown even when that row was deleted meanwhile', async () => {
    const store = await seeded(rows);
    const variables = { ...historyVariables({ month: 'all' } as never), first: 2 };
    const ids = (page: Record<string, any>) => page.transactions.edges.map((e: { node: { id: string } }) => e.node.id); // eslint-disable-line @typescript-eslint/no-explicit-any
    const all = ids(await run(store, HISTORY_QUERY, { ...variables, first: 10 }));
    const first = await run(store, HISTORY_QUERY, variables);
    const after = first.transactions.pageInfo.endCursor;
    // The cursor's row (the second one shown) is deleted before "load more".
    await run(store, DELETE_TRANSACTION_MUTATION, { id: all[1] });
    const next = ids(await run(store, HISTORY_QUERY, { ...variables, after }));
    // The page after it, not the first page again.
    assert.deepEqual(next, all.slice(2, 4));
  });
});
