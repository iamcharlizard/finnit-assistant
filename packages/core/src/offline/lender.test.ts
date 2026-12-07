import { strict as assert } from 'node:assert';
import { describe, it } from 'node:test';

import {
  LENDER_PAYMENT_ITEMS_QUERY,
  LENDER_REOPEN_OPTIONS_QUERY,
  RECORD_LENDER_PAYMENT_MUTATION,
  REOPEN_LENDER_PAYMENT_MUTATION,
} from '../debts/lender-payment';
import { TRANSACTION_DETAIL_QUERY } from '../transaction-detail/types';
import { RECORD_DEBT_PAYMENT_MUTATION } from '../debts/api';
import { pullChanges, type SyncTransport } from './engine';
import { executeLocal, type LocalContext } from './local-graphql';
import { LOCAL_ROOTS, operationCoverage } from './roots';
import { MemoryStore } from './store';
import type { ServerRow } from './types';

const USER = 'user-1';
const NOW = new Date('2026-12-06T18:00:00Z');
const day = (d: string) => `${d}T00:00:00.000Z`;
const row = (entity: string, data: Record<string, unknown>): ServerRow => ({
  entity,
  id: String(data.id),
  version: 1,
  data,
});

let n = 0;
async function seeded(rows: ServerRow[]) {
  n = 0;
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
function context(store: MemoryStore): LocalContext {
  return {
    store,
    userId: USER,
    locale: 'es',
    today: '2026-12-06',
    now: NOW,
    uuid: () => `new-${++n}`,
    persisted: null,
    stale: new Set(),
  };
}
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

const loan = (id: string, name: string) =>
  row('Debt', {
    id,
    userId: USER,
    name,
    kind: 'loan',
    loanType: 'personal',
    principal: '0',
    totalToRepay: null,
    installmentAmount: null,
    status: 'active',
    lenderName: 'Oscar',
    lenderContactId: 'oscar',
    startDate: day('2026-11-01'),
    createdAt: day('2026-11-01'),
  });
const charge = (
  id: string,
  debtId: string,
  total: string,
  installments: number | null,
  description: string | null,
) =>
  row('DebtCharge', {
    id,
    debtId,
    date: day('2026-11-01'),
    description,
    principal: total,
    totalToRepay: total,
    installments,
    installmentsPaid: 0,
    firstPaymentDate: null,
    paymentDay: installments && installments > 1 ? 2 : null,
    destination: 'purchase',
    createdAt: day('2026-11-01'),
  });
const installment = (
  chargeId: string,
  number: number,
  dueDate: string | null,
  amount: string,
  paidAmount = '0',
) =>
  row('DebtChargeInstallment', {
    id: `${chargeId}#${number}`,
    chargeId,
    number,
    dueDate: dueDate && day(dueDate),
    amount,
    paidAmount,
  });

const rows = [
  row('Account', {
    id: 'acc',
    userId: USER,
    type: 'debit',
    name: 'Nómina',
    currency: 'MXN',
    balanceCurrent: '9000.00',
    archived: false,
    createdAt: day('2026-01-01'),
  }),
  row('Contact', {
    id: 'oscar',
    userId: USER,
    name: 'Oscar',
    createdAt: day('2026-01-01'),
  }),
  loan('a', 'Préstamo de Oscar'),
  loan('b', 'Tarjeta de Oscar'),
  charge('first', 'a', '2000.00', null, null),
  charge('renta', 'a', '1000.00', 1, 'Renta'),
  charge('lav', 'b', '600.00', 3, 'Lavadora'),
  installment('first', 1, null, '2000.00'),
  installment('renta', 1, '2026-12-15', '1000.00'),
  installment('lav', 1, '2026-12-02', '200.00', '50.00'),
  installment('lav', 2, '2027-01-02', '200.00'),
  installment('lav', 3, '2027-02-02', '200.00'),
  row('DebtPayment', {
    id: 'p0',
    debtId: 'b',
    transactionId: null,
    isHistorical: true,
    amount: '50.00',
    date: day('2026-11-20'),
    chargeId: null,
  }),
];

describe('offline lender payments', () => {
  it('lists what is owed to the person on the device', async () => {
    const store = await seeded(rows);
    assert.equal(operationCoverage(LENDER_PAYMENT_ITEMS_QUERY).local, true);
    const { lenderPaymentItems } = await run(
      store,
      LENDER_PAYMENT_ITEMS_QUERY,
      { contactId: 'oscar' },
    );
    assert.equal(lenderPaymentItems.lenderName, 'Oscar');
    assert.equal(lenderPaymentItems.totalDue, 3550);
    const ids = lenderPaymentItems.loans.flatMap(
      (l: { items: { id: string }[] }) => l.items.map((i) => i.id),
    );
    assert.deepEqual(ids, ['renta#1', 'first#1', 'lav#1', 'lav#2', 'lav#3']);
  });

  it('records one payment over two loans and queues it', async () => {
    const store = await seeded(rows);
    assert.equal(operationCoverage(RECORD_LENDER_PAYMENT_MUTATION).local, true);
    const { recordLenderPayment } = await run(
      store,
      RECORD_LENDER_PAYMENT_MUTATION,
      {
        input: {
          contactId: 'oscar',
          accountId: 'acc',
          amount: 900,
          date: '2026-12-06',
          itemIds: ['lav#1'],
          receiverId: 'renta#1',
        },
      },
    );
    assert.deepEqual([...recordLenderPayment.debtIds].sort(), ['a', 'b']);
    const payments = (await store.list('DebtPayment', {})).filter(
      (p) => p.transactionId === recordLenderPayment.transactionId,
    );
    assert.deepEqual(payments.map((p) => [p.debtId, Number(p.amount)]).sort(), [
      ['a', 750],
      ['b', 150],
    ]);
    assert.equal(
      Number((await store.get('DebtChargeInstallment', 'lav#1'))?.paidAmount),
      200,
    );
    assert.equal(
      Number((await store.get('DebtChargeInstallment', 'renta#1'))?.paidAmount),
      750,
    );
    assert.equal(
      Number((await store.get('Account', 'acc'))?.balanceCurrent),
      8100,
    );
    const [op] = await store.ops();
    assert.equal(op?.entity, 'Contact');
    assert.equal(op?.kind, 'recordLenderPayment');
  });

  it('refuses money left without a receiver', async () => {
    const store = await seeded(rows);
    const result = await executeLocal(
      RECORD_LENDER_PAYMENT_MUTATION,
      {
        input: {
          contactId: 'oscar',
          accountId: 'acc',
          amount: 500,
          date: '2026-12-06',
          itemIds: ['lav#1'],
        },
      },
      context(store),
      LOCAL_ROOTS,
    );
    assert.match(result.errors?.[0]?.message ?? '', /needsReceiver/);
  });

  it("maps a personal loan's recordDebtPayment onto its installments", async () => {
    const store = await seeded(rows);
    await run(store, RECORD_DEBT_PAYMENT_MUTATION, {
      input: { debtId: 'b', accountId: 'acc', amount: 250, date: '2026-12-06' },
    });
    assert.equal(
      Number((await store.get('DebtChargeInstallment', 'lav#1'))?.paidAmount),
      200,
    );
    assert.equal(
      Number((await store.get('DebtChargeInstallment', 'lav#2'))?.paidAmount),
      100,
    );
    const [op] = await store.ops();
    assert.equal(op?.kind, 'recordPayment');
  });
});

describe('offline: existing movements and reopening', () => {
  const movement = row('Transaction', {
    id: 't-exist',
    userId: USER,
    accountId: 'acc',
    categoryId: null,
    type: 'expense',
    amount: '200.00',
    balanceEffect: '-200.00',
    currency: 'MXN',
    txnDate: day('2026-12-05'),
    description: 'Transferencia a Oscar',
    merchantName: null,
    isPending: false,
    inProcess: false,
    cancelledAt: null,
    source: 'manual',
    createdAt: day('2026-12-05'),
  });
  const paid = async (store: MemoryStore, id: string) =>
    Number((await store.get('DebtChargeInstallment', id))?.paidAmount);

  it('uses an expense already recorded as the payment, no new movement', async () => {
    const store = await seeded([...rows, movement]);
    const { recordLenderPayment } = await run(
      store,
      RECORD_LENDER_PAYMENT_MUTATION,
      {
        input: {
          contactId: 'oscar',
          transactionId: 't-exist',
          itemIds: ['lav#2'],
        },
      },
    );
    assert.equal(recordLenderPayment.transactionId, 't-exist');
    assert.equal(await paid(store, 'lav#2'), 200);
    assert.equal(
      Number((await store.get('Account', 'acc'))?.balanceCurrent),
      9000,
    );
    const [op] = await store.ops();
    assert.equal(op?.args?.transactionId, undefined);
    assert.equal(
      (op?.args?.input as { transactionId?: string }).transactionId,
      't-exist',
    );
    // It pays something now: a second time is refused.
    const again = await executeLocal(
      RECORD_LENDER_PAYMENT_MUTATION,
      {
        input: { contactId: 'oscar', transactionId: 't-exist', itemIds: [] },
      },
      context(store),
      LOCAL_ROOTS,
    );
    assert.match(again.errors?.[0]?.message ?? '', /already pays/);

    // The movement's detail lists the loan and the installment.
    const { transaction } = await run(store, TRANSACTION_DETAIL_QUERY, {
      id: 't-exist',
    });
    assert.equal(transaction.loanPayments.length, 1);
    assert.deepEqual(
      transaction.loanPayments[0].items.map(
        (i: { id: string; number: number; of: number; amount: number }) => [
          i.id,
          i.number,
          i.of,
          i.amount,
        ],
      ),
      [['lav#2', 2, 3, 200]],
    );
    assert.equal(transaction.loanPayments[0].lenderName, 'Oscar');
    assert.equal(transaction.loanPayment.debtId, 'b');
  });

  it('reopens a payment and moves its money: to a receiver, then oldest first', async () => {
    const store = await seeded(rows);
    await run(store, RECORD_LENDER_PAYMENT_MUTATION, {
      input: {
        contactId: 'oscar',
        accountId: 'acc',
        amount: 900,
        date: '2026-12-06',
        itemIds: ['lav#1'],
        receiverId: 'renta#1',
      },
    });
    assert.equal(operationCoverage(LENDER_REOPEN_OPTIONS_QUERY).local, true);
    const { lenderReopenOptions } = await run(
      store,
      LENDER_REOPEN_OPTIONS_QUERY,
      { itemId: 'renta#1' },
    );
    assert.equal(lenderReopenOptions.freed, 750);
    const receivers = lenderReopenOptions.receivers.loans.flatMap(
      (l: { items: { id: string }[] }) => l.items.map((i) => i.id),
    );
    assert.equal(receivers.includes('renta#1'), false);

    assert.equal(operationCoverage(REOPEN_LENDER_PAYMENT_MUTATION).local, true);
    const { reopenLenderPayment } = await run(
      store,
      REOPEN_LENDER_PAYMENT_MUTATION,
      { input: { itemId: 'renta#1', itemIds: [], receiverId: 'first#1' } },
    );
    assert.equal(reopenLenderPayment.moved, 750);
    assert.equal(await paid(store, 'renta#1'), 0);
    assert.equal(await paid(store, 'first#1'), 750);

    // The TV's first installment: its $150 go oldest first (the rent, loan a).
    await run(store, REOPEN_LENDER_PAYMENT_MUTATION, {
      input: { itemId: 'lav#1' },
    });
    assert.equal(await paid(store, 'lav#1'), 50);
    assert.equal(await paid(store, 'renta#1'), 150);
    const movementId = (await store.list('Transaction', {})).find(
      (t) => Number(t.amount) === 900,
    )!.id;
    const payments = (await store.list('DebtPayment', {})).filter(
      (p) => p.transactionId === movementId,
    );
    assert.deepEqual(payments.map((p) => [p.debtId, Number(p.amount)]).sort(), [
      ['a', 900],
    ]);
    const ops = await store.ops();
    assert.equal(ops.at(-1)?.kind, 'reopenLenderPayment');

    const overflow = await executeLocal(
      REOPEN_LENDER_PAYMENT_MUTATION,
      { input: { itemId: 'first#1', receiverId: 'lav#2' } },
      context(store),
      LOCAL_ROOTS,
    );
    assert.match(overflow.errors?.[0]?.message ?? '', /receiverOverflow/);
  });
});
