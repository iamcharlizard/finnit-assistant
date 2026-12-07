import { strict as assert } from 'node:assert';
import { describe, it } from 'node:test';

import { testLocalizer } from '@finnit/core/i18n/testing';
import {
  buildCardInstallmentInput,
  newCardInstallmentForm,
  withCardInstallmentChange,
} from './card-installments';
import { cardPurchaseView } from './detail-view';
import {
  installmentsReversalDescription,
  linkInstallmentsReversal,
  reversalPlanPrefill,
  toInstallmentsReversalView,
  unlinkInstallmentsReversal,
  type ApiInstallmentsReversalOptions,
} from './installments-reversal';

const es = testLocalizer('es');

const options: ApiInstallmentsReversalOptions = {
  accountId: 'card',
  amount: 5098,
  linked: null,
  suggestedKey: 'plan:d1',
  candidates: [
    {
      key: 'plan:d1',
      debtId: 'd1',
      debtName: 'Regalo mamá',
      purchaseTransactionId: null,
      purchaseName: null,
      purchaseDate: '2026-11-15T00:00:00.000Z',
      amount: 5098,
      installmentsTotal: 3,
      fits: true,
    },
    {
      key: 'purchase:tx',
      debtId: null,
      debtName: null,
      purchaseTransactionId: 'tx',
      purchaseName: 'TAF FORUM',
      purchaseDate: '2026-11-15T00:00:00.000Z',
      amount: 5098,
      installmentsTotal: null,
      fits: true,
    },
  ],
};

describe('paso a meses: linking a card credit to its purchase', () => {
  it('lists plans to link and expenses to create a plan from', () => {
    const view = toInstallmentsReversalView(options, 'MXN', es);
    assert.equal(view.linked, null);
    assert.equal(view.initialKey, 'plan:d1');
    assert.equal(view.loading, 'Buscando compras de $5,098.00…');
    assert.deepEqual(
      view.rows.map((r) => [r.title, r.meta, r.action, r.proposed]),
      [
        ['Regalo mamá', 'Compra a meses de $5,098.00 del 15 nov', 'link', true],
        [
          'TAF FORUM',
          'Gasto de $5,098.00 del 15 nov · sin compra a meses',
          'create',
          false,
        ],
      ],
    );
    assert.notEqual(view.rows[1]!.hint, null);
    const linked = toInstallmentsReversalView(
      {
        ...options,
        linked: { debtId: 'd1', debtName: 'Regalo mamá' },
        suggestedKey: null,
      },
      'MXN',
      es,
    );
    assert.equal(linked.linkedDebtId, 'd1');
    assert.match(linked.linked ?? '', /Regalo mamá/);
    assert.equal(
      installmentsReversalDescription(
        { amount: 5098, currency: 'MXN', txnDate: '2026-11-22T00:00:00.000Z' },
        es,
      ),
      'El banco devolvió $5,098.00 el 22 nov al pasar una compra a meses. Elige la compra para que no cuente como pago a la tarjeta.',
    );
  });

  it('runs the link and unlink mutations', async () => {
    const calls: unknown[] = [];
    const run = async <T>(_query: string, variables?: unknown) => {
      calls.push(variables);
      return {
        linkInstallmentsReversal: { id: 'd1', name: 'Regalo mamá' },
        unlinkInstallmentsReversal: { id: 'd1', name: 'Regalo mamá' },
      } as T;
    };
    const plan = await linkInstallmentsReversal('credit', 'd1', 'tx', run);
    assert.equal(plan.name, 'Regalo mamá');
    await unlinkInstallmentsReversal('d1', run);
    assert.deepEqual(calls, [
      { debtId: 'd1', transactionId: 'credit', purchaseTransactionId: 'tx' },
      { debtId: 'd1' },
    ]);
  });

  it('creates the plan from the expense and the credit; nothing billed yet', () => {
    const prefill = reversalPlanPrefill(options.candidates[1]!, {
      id: 'credit',
      accountId: 'card',
    });
    assert.deepEqual(prefill, {
      name: 'TAF FORUM',
      accountId: 'card',
      principal: '5098.00',
      purchaseDate: '2026-11-15',
      purchaseTransactionId: 'tx',
      reversalTransactionId: 'credit',
    });
    const today = '2027-02-01';
    const form = withCardInstallmentChange(
      newCardInstallmentForm(today, prefill),
      { months: '3' },
      { accounts: [], today },
    );
    assert.equal(form.installmentsPaid, '0');
    const input = buildCardInstallmentInput(form);
    assert.equal(input.reversalTransactionId, 'credit');
    assert.equal(input.purchaseTransactionId, 'tx');
    assert.equal(input.installmentsPaid, 0);
  });

  it("says how a plan's installments are charged on its page", () => {
    const base = {
      loanType: 'card_installments' as const,
      purchaseTransactionId: 'tx',
    };
    assert.equal(
      cardPurchaseView({ ...base, reversalTransactionId: null }, es.t)?.state,
      'linked',
    );
    assert.equal(
      cardPurchaseView({ ...base, reversalTransactionId: 'credit' }, es.t)
        ?.state,
      'reversed',
    );
    assert.equal(
      cardPurchaseView(
        { loanType: 'personal', purchaseTransactionId: null },
        es.t,
      ),
      null,
    );
  });
});
