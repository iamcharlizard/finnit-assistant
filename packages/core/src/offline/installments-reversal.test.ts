import { strict as assert } from 'node:assert';
import { describe, it } from 'node:test';

import { CARD_PERIODS_QUERY } from '../accounts/card-period';
import {
  INSTALLMENTS_REVERSAL_OPTIONS_QUERY,
  LINK_INSTALLMENTS_REVERSAL_MUTATION,
  UNLINK_INSTALLMENTS_REVERSAL_MUTATION,
} from '../debts/installments-reversal';
import { TRANSACTION_DETAIL_QUERY } from '../transaction-detail/types';
import { pullChanges, type SyncTransport } from './engine';
import { executeLocal, type LocalContext } from './local-graphql';
import { LOCAL_ROOTS, operationCoverage } from './roots';
import { MemoryStore } from './store';
import type { ServerRow } from './types';

const USER = 'user-1';
const NOW = new Date('2026-11-29T18:00:00Z');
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

const movement = (
  id: string,
  type: string,
  amount: number,
  effect: number,
  date: string,
) =>
  row('Transaction', {
    id,
    userId: USER,
    accountId: 'card',
    type,
    amount: String(amount),
    balanceEffect: effect,
    currency: 'MXN',
    txnDate: day(date),
    merchantName: `M ${id}`,
    isPending: false,
    cancelledAt: null,
    source: 'imported',
    createdAt: day(date),
  });

// Card cut-off on the 20th, due on the 10th. "Regalo mamá" (5,098) on Nov
// 15 moved to installments: the bank returned it on Nov 22 and charged the
// first installment the same day.
const rows = [
  row('Account', {
    id: 'card',
    userId: USER,
    type: 'credit',
    name: 'Explora',
    currency: 'MXN',
    balanceCurrent: '-1699.33',
    archived: false,
    createdAt: day('2026-01-01'),
  }),
  row('CreditCardTerms', {
    id: 'card',
    accountId: 'card',
    statementDay: 20,
    paymentDueDay: 10,
    interestRateAnnual: '60',
  }),
  movement('purchase', 'expense', 5098, -5098, '2026-11-15'),
  movement('reversal', 'adjustment', 5098, 5098, '2026-11-22'),
  movement('first', 'expense', 1699.33, -1699.33, '2026-11-22'),
  row('Debt', {
    id: 'plan',
    userId: USER,
    name: 'Regalo mamá',
    kind: 'loan',
    loanType: 'card_installments',
    linkedAccountId: 'card',
    principal: '5098',
    totalToRepay: '5098',
    installmentsTotal: 3,
    installmentAmount: '1699.33',
    startDate: day('2026-11-15'),
    status: 'active',
    purchaseTransactionId: null,
    reversalTransactionId: null,
    createdAt: day('2026-11-23'),
  }),
];

const closedPaid = async (store: MemoryStore) => {
  const periods = await run(store, CARD_PERIODS_QUERY, {
    accountId: 'card',
    first: 2,
  });
  const closed = periods.creditCardPeriods.edges[1].node;
  assert.equal(closed.statementDate, day('2026-11-20'));
  return closed.paid as number;
};

describe('offline paso a meses (a purchase moved to installments)', () => {
  it('offers the plan, links the credit with its purchase and stops counting it as a payment', async () => {
    const store = await seeded(rows);
    assert.equal(
      operationCoverage(INSTALLMENTS_REVERSAL_OPTIONS_QUERY).local,
      true,
    );
    assert.equal(await closedPaid(store), 5098);

    const { installmentsReversalOptions: options } = await run(
      store,
      INSTALLMENTS_REVERSAL_OPTIONS_QUERY,
      { transactionId: 'reversal' },
    );
    assert.equal(options.amount, 5098);
    assert.equal(options.linked, null);
    assert.equal(options.suggestedKey, 'plan:plan');
    assert.deepEqual(
      options.candidates.map((c: { key: string; fits: boolean }) => [
        c.key,
        c.fits,
      ]),
      [
        ['plan:plan', true],
        ['purchase:purchase', true],
      ],
    );

    await run(store, LINK_INSTALLMENTS_REVERSAL_MUTATION, {
      debtId: 'plan',
      transactionId: 'reversal',
      purchaseTransactionId: 'purchase',
    });
    const plan = await store.get('Debt', 'plan');
    assert.equal(plan?.reversalTransactionId, 'reversal');
    assert.equal(plan?.purchaseTransactionId, 'purchase');
    const [op] = await store.ops();
    assert.equal(op?.kind, 'linkInstallmentsReversal');
    assert.deepEqual(op?.args, {
      transactionId: 'reversal',
      purchaseTransactionId: 'purchase',
    });

    // The credit is no card payment; the purchase moved to installments.
    assert.equal(await closedPaid(store), 0);
    const credit = await run(store, TRANSACTION_DETAIL_QUERY, {
      id: 'reversal',
    });
    assert.deepEqual(credit.transaction.installmentsReversalOf, {
      debtId: 'plan',
      debtName: 'Regalo mamá',
    });
    const purchase = await run(store, TRANSACTION_DETAIL_QUERY, {
      id: 'purchase',
    });
    assert.deepEqual(purchase.transaction.movedToInstallmentsOf, {
      debtId: 'plan',
      debtName: 'Regalo mamá',
    });
    const linked = await run(store, INSTALLMENTS_REVERSAL_OPTIONS_QUERY, {
      transactionId: 'reversal',
    });
    assert.deepEqual(linked.installmentsReversalOptions.linked, {
      debtId: 'plan',
      debtName: 'Regalo mamá',
    });

    await run(store, UNLINK_INSTALLMENTS_REVERSAL_MUTATION, { debtId: 'plan' });
    assert.equal(
      (await store.get('Debt', 'plan'))?.reversalTransactionId,
      null,
    );
    assert.equal(await closedPaid(store), 5098);
  });

  it('refuses a movement that is not a credit on a card', async () => {
    const store = await seeded(rows);
    const result = await executeLocal(
      INSTALLMENTS_REVERSAL_OPTIONS_QUERY,
      { transactionId: 'purchase' },
      context(store),
      LOCAL_ROOTS,
    );
    assert.match(result.errors?.[0]?.message ?? '', /credit/);
  });
});
