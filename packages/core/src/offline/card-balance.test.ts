import { strict as assert } from 'node:assert';
import { describe, it } from 'node:test';

import { pullChanges, type SyncTransport } from './engine';
import type { LocalContext } from './local-graphql';
import { LOCAL_ROOTS } from './roots';
import { MemoryStore } from './store';
import type { ServerRow } from './types';

/**
 * A running purchase in installments on a manual card whose rest the user
 * put in the card's balance (`cardBalanceFrom`): it counts like a purchase
 * charged whole, as the API's credit-cards service does.
 */
const USER = 'user-1';
const NOW = new Date('2026-12-09T18:00:00Z');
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
  today: '2026-12-09',
  now: NOW,
  uuid: () => `new-${++n}`,
  persisted: null,
  stale: new Set(),
});

const base = [
  // Owes 10,000, which already has the 6,000 left of the TV.
  row('Account', { id: 'card', userId: USER, type: 'credit', name: 'Oro', currency: 'MXN', balanceCurrent: '-10000', archived: false, createdAt: day('2026-01-01') }),
  row('CreditCardTerms', { id: 'card', accountId: 'card', statementDay: 20, paymentDueDay: 10, interestRateAnnual: null }),
];

function plan(cardBalanceFrom: string | null) {
  const dues = Array.from({ length: 12 }, (_, i) => {
    const month = 12 + i;
    const y = 2026 + Math.floor((month - 1) / 12);
    const m = ((month - 1) % 12) + 1;
    return `${y}-${String(m).padStart(2, '0')}-20`;
  });
  return [
    row('Debt', {
      id: 'tv',
      userId: USER,
      name: 'Pantalla',
      kind: 'loan',
      loanType: 'card_installments',
      linkedAccountId: 'card',
      status: 'active',
      principal: '6000',
      totalToRepay: '6000',
      installmentAmount: '500',
      installmentsTotal: 12,
      startDate: day('2026-11-21'),
      purchaseTransactionId: null,
      reversalTransactionId: null,
      cardBalanceFrom: cardBalanceFrom ? day(cardBalanceFrom) : null,
      createdAt: day('2026-12-01'),
    }),
    row('RecurringExpense', { id: 'tv-exp', userId: USER, accountId: 'card', debtId: 'tv', kind: 'installment', name: 'Pantalla', amount: '500', active: true }),
    ...dues.map((due, i) =>
      row('RecurringOccurrence', {
        id: `occ-${i}`,
        recurringExpenseId: 'tv-exp',
        dueDate: day(due),
        expectedAmount: '500',
        status: 'upcoming',
        transactionId: null,
      }),
    ),
  ];
}

describe('offline card plans in the balance (cardBalanceFrom)', () => {
  it('counts what is left inside the debt instead of on top', async () => {
    const before = context(await seeded([...base, ...plan(null)]));
    const outside = (await LOCAL_ROOTS.Query.creditUsage!({ accountId: 'card' }, before)) as Record<string, number>;
    assert.deepEqual([outside.used, outside.installments, outside.outside], [10000, 0, 6000]);

    const after = context(await seeded([...base, ...plan('2026-12-01')]));
    const inside = (await LOCAL_ROOTS.Query.creditUsage!({ accountId: 'card' }, after)) as Record<string, number>;
    assert.deepEqual([inside.used, inside.installments, inside.oneOff, inside.outside], [10000, 6000, 4000, 0]);
  });

  it("leaves the cycle's installment out of what is pending once it is in the balance", async () => {
    const pending = async (from: string | null) => {
      const ctx = context(await seeded([...base, ...plan(from)]));
      const period = (await LOCAL_ROOTS.Query.creditCardPeriod!({ accountId: 'card', statementDate: day('2026-12-20') }, ctx)) as Record<string, number>;
      return [period.pendingInstallments, period.deferredInstallments];
    };
    const [billedMonthly] = await pending(null);
    assert.equal(billedMonthly, 500);
    const [inBalance, deferred] = await pending('2026-12-01');
    assert.equal(inBalance, 0);
    assert.equal(deferred, 5500);
  });

  it("creates a plan 'included' on a manual card and leaves 'add' to the server", async () => {
    const store = await seeded(base);
    const input = {
      name: 'Pantalla',
      kind: 'loan',
      loanType: 'card_installments',
      principal: 6000,
      linkedAccountId: 'card',
      startDate: '2026-11-21',
      installmentsTotal: 12,
      installmentsPaid: 0,
      interestMode: 'total_amount',
      totalToRepay: 6000,
    };
    const created = (await LOCAL_ROOTS.Mutation.createDebt!({ input: { ...input, cardBalance: 'included' } }, context(store))) as Record<string, unknown>;
    assert.equal(created.cardBalanceFrom, day('2026-12-09'));
    const [op] = await store.ops();
    assert.equal((op?.args as { input: Record<string, unknown> }).input.cardBalance, 'included');

    await assert.rejects(async () => LOCAL_ROOTS.Mutation.createDebt!({ input: { ...input, cardBalance: 'add' } }, context(store)), /OFFLINE_UNSUPPORTED/);
    await assert.rejects(async () =>
      LOCAL_ROOTS.Mutation.createDebt!({ input: { ...input, purchaseTransactionId: 'txn', cardBalance: 'included' } }, context(store)),
      /cardPlanBalanceNotAllowed/,
    );
  });

  it('refuses it on a card a bank connection brought in', async () => {
    const store = await seeded([...base, row('LinkedAccount', { id: 'la', accountId: 'card', connectionId: 'conn' })]);
    await assert.rejects(async () =>
      LOCAL_ROOTS.Mutation.createDebt!(
        { input: { name: 'X', kind: 'loan', loanType: 'card_installments', principal: 100, linkedAccountId: 'card', startDate: '2026-12-01', installmentsTotal: 3, cardBalance: 'included' } },
        context(store),
      ),
      /cardPlanBalanceNotAllowed/,
    );
  });
});

describe('onboarding and card plans through the local GraphQL', () => {
  it('answers the checklist signals and the card plans tab on the device', async () => {
    const { executeLocal } = await import('./local-graphql');
    const { operationCoverage } = await import('./roots');
    const { ONBOARDING_SIGNALS_QUERY } = await import('../onboarding/request');
    const { CARD_PLANS_QUERY } = await import('../debts/card-plans');
    const store = await seeded([...base, ...plan('2026-12-01')]);
    for (const query of [ONBOARDING_SIGNALS_QUERY, CARD_PLANS_QUERY]) {
      assert.equal(operationCoverage(query).local, true);
    }
    const signals = await executeLocal(ONBOARDING_SIGNALS_QUERY, {}, context(store), LOCAL_ROOTS);
    assert.equal(signals.errors, undefined, signals.errors?.map((e) => e.message).join('; '));
    const data = signals.data as { accounts: { edges: unknown[] }; debts: { totalCount: number } };
    assert.equal(data.accounts.edges.length, 1);
    assert.equal(data.debts.totalCount, 1);
    const plans = await executeLocal(CARD_PLANS_QUERY, { first: 50 }, context(store), LOCAL_ROOTS);
    assert.equal(plans.errors, undefined, plans.errors?.map((e) => e.message).join('; '));
    const [tv] = (plans.data as { debts: { edges: { node: { cardBalanceFrom: string | null } }[] } }).debts.edges;
    assert.equal(tv?.node.cardBalanceFrom, day('2026-12-01'));
  });
});
