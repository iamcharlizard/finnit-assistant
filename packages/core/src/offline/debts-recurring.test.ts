import { strict as assert } from 'node:assert';
import { describe, it } from 'node:test';

import { CREATE_DEBT_MUTATION, RECORD_DEBT_PAYMENT_MUTATION } from '../debts/api';
import { DEBT_DETAIL_QUERY, DEBTS_QUERY } from '../debts/request';
import { ACCEPT_MATCH_MUTATION, DISMISS_MATCH_MUTATION, MARK_PAID_MUTATION, REOPEN_MUTATION } from '../recurring/api';
import { RECURRING_QUERY } from '../recurring/request';
import { RECURRING_DETAIL_QUERY, recurringDetailVariables } from '../recurring/detail';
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

// Ids are unique across a test's changes, like real UUIDs (seeded() starts over).
let n = 0;
function context(store: MemoryStore): LocalContext {
  return { store, userId: USER, locale: 'es', today: '2026-11-29', now: NOW, uuid: () => `new-${++n}`, persisted: null, stale: new Set() };
}

async function run(store: MemoryStore, query: string, variables: Record<string, unknown> = {}) {
  const result = await executeLocal(query, variables, context(store), LOCAL_ROOTS);
  assert.equal(result.errors, undefined, result.errors?.map((e) => e.message).join('; '));
  return result.data as Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
}

const account = row('Account', {
  id: 'acc',
  userId: USER,
  type: 'debit',
  name: 'Nómina',
  currency: 'MXN',
  balanceCurrent: '5000.00',
  archived: false,
  createdAt: day('2026-01-01'),
});
const loanCategory = row('Category', {
  id: 'cat-loans',
  userId: null,
  name: 'Loan Payments',
  key: 'categories.debts.loan_payments',
  kind: 'expense',
  isDefault: true,
  createdAt: day('2026-01-01'),
});

describe('offline recurring payments', () => {
  const netflix = row('RecurringExpense', {
    id: 'rec',
    userId: USER,
    name: 'Netflix',
    kind: 'subscription',
    trackingMode: 'manual',
    frequency: 'monthly',
    interval: 1,
    startDate: day('2026-10-05'),
    endDate: null,
    amount: '219.00',
    isVariableAmount: false,
    currency: 'MXN',
    accountId: 'acc',
    categoryId: null,
    debtId: null,
    installmentsTotal: null,
    installmentsPaid: 0,
    active: true,
    nextDueDate: day('2026-12-05'),
    createdAt: day('2026-10-01'),
  });
  const paidNovember = row('RecurringOccurrence', {
    id: 'occ-nov',
    recurringExpenseId: 'rec',
    dueDate: day('2026-11-05'),
    originalDueDate: null,
    expectedAmount: '219.00',
    paidAmount: '0',
    status: 'paid',
    transactionId: null,
  });

  it('shows the payments the server has not generated yet and pays one offline', async () => {
    const store = await seeded([account, netflix, paidNovember]);
    const variables = { from: day('2026-11-01'), to: '2026-12-31T23:59:59.999Z', first: 200, exclude: true };
    assert.equal(operationCoverage(RECURRING_QUERY).local, true);
    const before = await run(store, RECURRING_QUERY, variables);
    assert.deepEqual(
      before.upcomingPayments.map((p: { occurrenceId: string; status: string; dueDate: string }) => [p.occurrenceId, p.status, p.dueDate]),
      [
        ['occ-nov', 'paid', day('2026-11-05')],
        ['v~rec~2026-12-05', 'upcoming', day('2026-12-05')],
      ],
    );
    assert.deepEqual(before.recurringExpensesSummary.totals, [{ currency: 'MXN', monthlyCost: 219 }]);
    assert.equal(before.active.edges.length, 1);

    const paid = await run(store, MARK_PAID_MUTATION, { occurrenceId: 'v~rec~2026-12-05' });
    assert.deepEqual(paid.markRecurringPaymentPaid, { id: 'v~rec~2026-12-05', status: 'paid' });
    const [op] = await store.ops();
    assert.equal(op?.kind, 'pay');
    // The server finds its own occurrence by the expense and the schedule date.
    assert.deepEqual(op?.args, { occurrenceId: 'v~rec~2026-12-05', recurringExpenseId: 'rec', scheduleDate: day('2026-12-05') });

    const after = await run(store, RECURRING_QUERY, variables);
    assert.equal(after.upcomingPayments.at(-1).status, 'paid');

    await run(store, REOPEN_MUTATION, { occurrenceId: 'v~rec~2026-12-05' });
    const reopened = await run(store, RECURRING_QUERY, variables);
    assert.equal(reopened.upcomingPayments.at(-1).status, 'upcoming');
  });

  it('finds the expenses that could be a payment and links one to a payment paid by hand', async () => {
    const tx = (id: string, data: Record<string, unknown>) =>
      row('Transaction', {
        id,
        userId: USER,
        accountId: 'acc',
        type: 'expense',
        currency: 'MXN',
        isPending: false,
        cancelledAt: null,
        description: null,
        createdAt: day('2026-11-01'),
        ...data,
      });
    const store = await seeded([
      account,
      netflix,
      paidNovember,
      tx('t-netflix', { amount: '219.00', txnDate: day('2026-11-06'), merchantName: 'NETFLIX.COM' }),
      tx('t-other', { amount: '220.00', txnDate: day('2026-11-04'), merchantName: 'OXXO' }),
      tx('t-far', { amount: '219.00', txnDate: day('2026-02-01'), merchantName: 'Netflix' }),
      tx('t-big', { amount: '900.00', txnDate: day('2026-11-05'), merchantName: 'Liverpool' }),
    ]);
    const query = `query C($occurrenceId: ID!, $search: String) { recurringExpenseCandidates(occurrenceId: $occurrenceId, search: $search) { transactionId nameMatch exactAmount accountName } }`;
    assert.equal(operationCoverage(query).local, true);
    const found = await run(store, query, { occurrenceId: 'occ-nov' });
    assert.deepEqual(
      found.recurringExpenseCandidates.map((c: { transactionId: string }) => c.transactionId),
      ['t-netflix', 't-other'],
    );
    assert.equal(found.recurringExpenseCandidates[0].nameMatch, true);
    assert.equal(found.recurringExpenseCandidates[0].accountName, 'Nómina');
    const searched = await run(store, query, { occurrenceId: 'occ-nov', search: 'liver' });
    assert.deepEqual(searched.recurringExpenseCandidates.map((c: { transactionId: string }) => c.transactionId), ['t-big']);

    // Paid by hand: it only takes the expense.
    await run(store, MARK_PAID_MUTATION, { occurrenceId: 'occ-nov', transactionId: 't-netflix' });
    const occurrence = await store.get('RecurringOccurrence', 'occ-nov');
    assert.equal(occurrence?.status, 'paid');
    assert.equal(occurrence?.transactionId, 't-netflix');
    const [op] = await store.ops();
    assert.equal(op?.kind, 'pay');
    // Now linked, the expense is no longer a candidate anywhere.
    const linked = await executeLocal(query, { occurrenceId: 'occ-nov' }, context(store), LOCAL_ROOTS);
    assert.match(linked.errors?.[0]?.message ?? '', /already linked/);
  });

  it('shows a doubtful match and confirms it offline (or dismisses it)', async () => {
    const charge = row('Transaction', {
      id: 't-raise',
      userId: USER,
      accountId: 'acc',
      type: 'expense',
      currency: 'MXN',
      amount: '279.00',
      txnDate: day('2026-11-06'),
      merchantName: 'NETFLIX.COM',
      description: null,
      isPending: false,
      cancelledAt: null,
      createdAt: day('2026-11-06'),
    });
    const open = row('RecurringOccurrence', {
      id: 'occ-nov',
      recurringExpenseId: 'rec',
      dueDate: day('2026-11-05'),
      originalDueDate: null,
      expectedAmount: '219.00',
      paidAmount: '0',
      status: 'missed',
      transactionId: null,
    });
    const match = (id: string, status = 'pending') =>
      row('RecurringMatchSuggestion', {
        id,
        userId: USER,
        occurrenceId: 'occ-nov',
        transactionId: 't-raise',
        reason: 'amount',
        status,
        createdAt: day('2026-11-06'),
        updatedAt: day('2026-11-06'),
      });
    const variables = { from: day('2026-11-01'), to: '2026-11-30T23:59:59.999Z', first: 200, exclude: true };

    const store = await seeded([account, netflix, open, charge, match('m1')]);
    const before = await run(store, RECURRING_QUERY, variables);
    assert.deepEqual(before.upcomingPayments[0].matchSuggestion, {
      id: 'm1',
      version: 1,
      transactionId: 't-raise',
      date: day('2026-11-06'),
      amount: 279,
      currency: 'MXN',
      description: 'NETFLIX.COM',
      reason: 'amount',
    });

    assert.equal(operationCoverage(ACCEPT_MATCH_MUTATION).local, true);
    await run(store, ACCEPT_MATCH_MUTATION, { id: 'm1', expectedVersion: 1 });
    const paid = await store.get('RecurringOccurrence', 'occ-nov');
    assert.equal(paid?.status, 'paid');
    assert.equal(paid?.transactionId, 't-raise');
    assert.equal((await store.get('RecurringMatchSuggestion', 'm1'))?.status, 'accepted');
    const [op] = await store.ops();
    assert.deepEqual([op?.entity, op?.kind], ['RecurringMatchSuggestion', 'accept']);
    const after = await run(store, RECURRING_QUERY, variables);
    assert.equal(after.upcomingPayments[0].matchSuggestion, null);

    const other = await seeded([account, netflix, open, charge, match('m2')]);
    await run(other, DISMISS_MATCH_MUTATION, { id: 'm2' });
    assert.equal((await other.get('RecurringOccurrence', 'occ-nov'))?.status, 'missed');
    assert.equal((await other.get('RecurringMatchSuggestion', 'm2'))?.status, 'dismissed');
  });

  it("answers a recurring payment's detail with what each payment charged", async () => {
    const charge = row('Transaction', {
      id: 't-nov',
      userId: USER,
      accountId: 'acc',
      type: 'expense',
      currency: 'MXN',
      amount: '229.00',
      txnDate: day('2026-11-05'),
      merchantName: 'NETFLIX.COM',
      isPending: false,
      cancelledAt: null,
      createdAt: day('2026-11-05'),
    });
    const linked = row('RecurringOccurrence', { ...paidNovember.data, transactionId: 't-nov' });
    const store = await seeded([account, netflix, linked, charge]);
    assert.equal(operationCoverage(RECURRING_DETAIL_QUERY).local, true);
    const data = await run(store, RECURRING_DETAIL_QUERY, recurringDetailVariables('rec', '2026-11-29'));
    assert.equal(data.recurringExpense.name, 'Netflix');
    assert.deepEqual(
      data.recurringExpenseOccurrences.map((o: { id: string; chargedAmount: number | null }) => [o.id, o.chargedAmount]),
      [['occ-nov', 229]],
    );
  });
});

describe('offline debts', () => {
  const loan = row('Debt', {
    id: 'debt',
    userId: USER,
    name: 'Crédito auto',
    description: null,
    kind: 'loan',
    loanType: 'institutional',
    principal: '1000.00',
    totalToRepay: '1200.00',
    interestRateAnnual: null,
    minPaymentAmount: null,
    installmentAmount: '100.00',
    installmentsTotal: 12,
    paymentFrequency: 'monthly',
    interestMode: 'total_amount',
    includesVat: false,
    periodicFee: null,
    openingFee: null,
    status: 'active',
    lenderName: 'Banco',
    startDate: day('2026-10-15'),
    depositAddsToBalance: true,
    createdAt: day('2026-10-01'),
  });
  const schedule = row('RecurringExpense', {
    id: 'loan-rec',
    userId: USER,
    name: 'Crédito auto',
    kind: 'loan',
    trackingMode: 'manual',
    frequency: 'monthly',
    interval: 1,
    startDate: day('2026-10-15'),
    endDate: null,
    amount: '100.00',
    currency: 'MXN',
    accountId: 'acc',
    categoryId: 'cat-loans',
    debtId: 'debt',
    installmentsTotal: 12,
    installmentsPaid: 1,
    active: true,
    nextDueDate: day('2026-12-15'),
    createdAt: day('2026-10-01'),
  });
  const occurrence = (id: string, date: string, status: string) =>
    row('RecurringOccurrence', {
      id,
      recurringExpenseId: 'loan-rec',
      dueDate: day(date),
      originalDueDate: null,
      expectedAmount: '100.00',
      paidAmount: '0',
      status,
      transactionId: null,
    });
  const firstPayment = row('DebtPayment', {
    id: 'pay-1',
    debtId: 'debt',
    transactionId: null,
    isHistorical: true,
    amount: '100.00',
    date: day('2026-10-15'),
    chargeId: null,
  });
  const rows = [
    account,
    loanCategory,
    loan,
    schedule,
    firstPayment,
    occurrence('o-oct', '2026-10-15', 'paid'),
    occurrence('o-nov', '2026-11-15', 'upcoming'),
    occurrence('o-dec', '2026-12-15', 'upcoming'),
  ];

  it('answers the debts screens on the device', async () => {
    const store = await seeded(rows);
    assert.equal(operationCoverage(DEBTS_QUERY).local, true);
    assert.equal(operationCoverage(DEBT_DETAIL_QUERY).local, true);
    const list = await run(store, DEBTS_QUERY, { first: 100 });
    const debt = list.debts.edges[0].node;
    assert.equal(debt.remainingBalance, 1100);
    assert.equal(debt.totalOwed, 1200);
    assert.equal(debt.monthlyPayment, 100);
    assert.equal(list.debtInsights.monthlyPayments, 100);
    assert.deepEqual(list.debtInsights.byType, [{ type: 'institutional', remaining: 1100, totalOwed: 1200, paid: 100, count: 1 }]);

    const detail = await run(store, DEBT_DETAIL_QUERY, { id: 'debt', debtId: 'debt' });
    // Two open payments generated, then projected ones until 1,100 are covered.
    const items = detail.loanSchedule as { status: string; projected: boolean; balance: number }[];
    assert.equal(items.length, 12);
    assert.equal(items.filter((i) => i.projected).length, 9);
    assert.equal(items.at(-1)?.balance, 0);
  });

  it('records a payment: the expense, the debt payment and the scheduled payment it pays', async () => {
    const store = await seeded(rows);
    const result = await run(store, RECORD_DEBT_PAYMENT_MUTATION, {
      input: { debtId: 'debt', accountId: 'acc', amount: 100, date: '2026-11-15' },
    });
    assert.deepEqual(result.recordDebtPayment, { id: 'debt' });

    const detail = await run(store, DEBT_DETAIL_QUERY, { id: 'debt', debtId: 'debt' });
    assert.equal(detail.debt.remainingBalance, 1000);
    assert.equal(detail.debt.installmentsPaid, 2);
    const november = detail.loanSchedule.find((i: { occurrenceId: string }) => i.occurrenceId === 'o-nov');
    assert.equal(november.status, 'paid');
    assert.equal(november.transactionId, 'new-1');
    assert.equal(detail.accounts.edges[0].node.balanceCurrent, 4900);

    const expense = await store.get('Transaction', 'new-1');
    assert.equal(expense?.categoryId, 'cat-loans');
    assert.equal((await store.get('RecurringExpense', 'loan-rec'))?.installmentsPaid, 2);
    const [op] = await store.ops();
    assert.deepEqual([op?.entity, op?.kind, op?.args?.transactionId, op?.args?.paymentId], ['Debt', 'recordPayment', 'new-1', 'new-2']);
  });

  it('refuses a payment above what is owed, like the API', async () => {
    const store = await seeded(rows);
    const result = await executeLocal(
      RECORD_DEBT_PAYMENT_MUTATION,
      { input: { debtId: 'debt', accountId: 'acc', amount: 5000, date: '2026-11-15' } },
      context(store),
      LOCAL_ROOTS,
    );
    assert.match(String(result.errors?.[0]?.message), /exceeds remaining debt balance/);
    assert.equal((await store.ops()).length, 0);
  });

  it('creates a debt that is not a loan', async () => {
    const store = await seeded([account]);
    await run(store, CREATE_DEBT_MUTATION, { input: { name: 'Préstamo de Ana', kind: 'other', principal: 800 } });
    const list = await run(store, DEBTS_QUERY, { first: 100 });
    assert.deepEqual(
      list.debts.edges.map((e: { node: { name: string; remainingBalance: number } }) => [e.node.name, e.node.remainingBalance]),
      [['Préstamo de Ana', 800]],
    );
  });
});
