import { strict as assert } from 'node:assert';
import { describe, it } from 'node:test';

import { ADD_DEBT_CHARGE_MUTATION, SETTLE_CHARGE_INSTALLMENTS_MUTATION, UPDATE_CHARGE_INSTALLMENT_MUTATION } from '../debts/api';
import { DEBT_DETAIL_QUERY } from '../debts/request';
import { pullChanges, type SyncTransport } from './engine';
import { executeLocal, type LocalContext } from './local-graphql';
import { LOCAL_ROOTS } from './roots';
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

function context(store: MemoryStore): LocalContext {
  return { store, userId: USER, locale: 'es', today: '2026-11-29', now: NOW, uuid: () => `new-${++n}`, persisted: null, stale: new Set() };
}

async function run(store: MemoryStore, query: string, variables: Record<string, unknown> = {}) {
  const result = await executeLocal(query, variables, context(store), LOCAL_ROOTS);
  assert.equal(result.errors, undefined, result.errors?.map((e) => e.message).join('; '));
  return result.data as Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
}

async function fails(store: MemoryStore, query: string, variables: Record<string, unknown>) {
  const result = await executeLocal(query, variables, context(store), LOCAL_ROOTS);
  assert.ok(result.errors?.length, 'expected an error');
  return result.errors![0]!.message;
}

describe('offline purchase installments', () => {
  const debt = row('Debt', {
    id: 'kueski',
    userId: USER,
    name: 'Kueski',
    description: null,
    kind: 'loan',
    loanType: 'purchase_financing',
    principal: '0',
    totalToRepay: null,
    interestRateAnnual: null,
    minPaymentAmount: null,
    installmentAmount: null,
    installmentsTotal: null,
    paymentFrequency: 'monthly',
    interestMode: null,
    includesVat: false,
    periodicFee: null,
    openingFee: null,
    status: 'active',
    lenderName: 'Kueski',
    startDate: day('2026-12-01'),
    depositAddsToBalance: true,
    createdAt: day('2026-11-01'),
  });
  const expense = row('RecurringExpense', {
    id: 'kueski-rec',
    userId: USER,
    name: 'Kueski',
    kind: 'loan',
    trackingMode: 'manual',
    frequency: 'monthly',
    interval: 1,
    startDate: day('2026-12-15'),
    endDate: null,
    amount: '0',
    isVariableAmount: true,
    currency: 'MXN',
    accountId: null,
    categoryId: null,
    debtId: 'kueski',
    active: true,
    nextDueDate: day('2026-12-15'),
    createdAt: day('2026-11-01'),
  });
  const charge = row('DebtCharge', {
    id: 'camas',
    debtId: 'kueski',
    date: day('2026-12-01'),
    description: 'Camas',
    principal: '400.00',
    totalToRepay: '400.00',
    installments: 2,
    installmentsPaid: 0,
    firstPaymentDate: null,
    interestMode: 'total_amount',
    interestRateAnnual: null,
    includesVat: false,
    destination: 'purchase',
    depositAddsToBalance: true,
    transactionId: null,
    purposeCategoryId: null,
    lendingMethod: null,
    createdAt: day('2026-12-01'),
  });
  const installment = (number: number, date: string) =>
    row('DebtChargeInstallment', {
      id: `camas#${number}`,
      chargeId: 'camas',
      number,
      dueDate: day(date),
      amount: '200.00',
      editedAt: null,
    });
  const occurrence = (id: string, date: string) =>
    row('RecurringOccurrence', {
      id,
      recurringExpenseId: 'kueski-rec',
      dueDate: day(date),
      originalDueDate: null,
      expectedAmount: '200.00',
      paidAmount: '0',
      status: 'upcoming',
      transactionId: null,
    });
  const rows = [debt, expense, charge, installment(1, '2026-12-15'), installment(2, '2027-01-15'), occurrence('o-dec', '2026-12-15'), occurrence('o-jan', '2027-01-15')];

  it('shows the stored installments and edits one offline, the payment of that day follows', async () => {
    const store = await seeded(rows);
    const detail = await run(store, DEBT_DETAIL_QUERY, { id: 'kueski', debtId: 'kueski' });
    assert.deepEqual(
      detail.debt.charges[0].schedule.map((r: { id: string; amount: number }) => [r.id, r.amount]),
      [
        ['camas#1', 200],
        ['camas#2', 200],
      ],
    );

    await run(store, UPDATE_CHARGE_INSTALLMENT_MUTATION, { input: { id: 'camas#2', amount: 260 } });
    const edited = await store.get('DebtChargeInstallment', 'camas#2');
    assert.equal(Number(edited?.amount), 260);
    assert.ok(edited?.editedAt);
    assert.equal(Number((await store.get('RecurringOccurrence', 'o-jan'))?.expectedAmount), 260);
    const after = await run(store, DEBT_DETAIL_QUERY, { id: 'kueski', debtId: 'kueski' });
    const jan = after.loanSchedule.find((s: { dueDate: string }) => s.dueDate.startsWith('2027-01-15'));
    assert.deepEqual(
      jan.installments.map((i: { id: string; amount: number }) => [i.id, i.amount]),
      [['camas#2', 260]],
    );

    // Not onto a day that isn't one of the loan's due dates.
    assert.match(await fails(store, UPDATE_CHARGE_INSTALLMENT_MUTATION, { input: { id: 'camas#1', dueDate: '2026-12-20' } }), /due dates/);

    // They add up to 460: the total becomes their sum.
    await run(store, SETTLE_CHARGE_INSTALLMENTS_MUTATION, { input: { chargeId: 'camas', mode: 'total' } });
    assert.equal(Number((await store.get('DebtCharge', 'camas'))?.totalToRepay), 460);
  });

  it('spreads the difference over the open installments', async () => {
    const store = await seeded(rows);
    await run(store, UPDATE_CHARGE_INSTALLMENT_MUTATION, { input: { id: 'camas#1', amount: 300 } });
    await run(store, SETTLE_CHARGE_INSTALLMENTS_MUTATION, { input: { chargeId: 'camas', mode: 'spread' } });
    assert.deepEqual(
      [Number((await store.get('DebtChargeInstallment', 'camas#1'))?.amount), Number((await store.get('DebtChargeInstallment', 'camas#2'))?.amount)],
      [250, 150],
    );
  });

  it('builds a new purchase installments with the ids the server will give them', async () => {
    const store = await seeded(rows);
    await run(store, ADD_DEBT_CHARGE_MUTATION, {
      input: { debtId: 'kueski', date: '2026-12-02', description: 'Molino', principal: 300, installments: 3, destination: 'purchase' },
    });
    const added = (await store.list('DebtCharge', { where: { debtId: 'kueski' } })).find((c) => c.description === 'Molino')!;
    const installments = (await store.list('DebtChargeInstallment', { where: { chargeId: added.id } })).sort((a, b) => Number(a.number) - Number(b.number));
    assert.deepEqual(
      installments.map((r) => [r.id, String(r.dueDate).slice(0, 10), Number(r.amount)]),
      [
        [`${added.id}#1`, '2026-12-15', 100],
        [`${added.id}#2`, '2027-01-15', 100],
        [`${added.id}#3`, '2027-02-15', 100],
      ],
    );
  });
});
