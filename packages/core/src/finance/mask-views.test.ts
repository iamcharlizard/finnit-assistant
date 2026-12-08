import { strict as assert } from 'node:assert';
import { describe, it } from 'node:test';

import {
  buildOverviewTimeline,
  maskOverviewTimeline,
} from '../accounts/all-balance';
import {
  buildAccountBalanceList,
  maskAccountBalanceList,
} from '../accounts/balance-list';
import {
  maskCardPeriodView,
  toCardPeriodView,
  type ApiCardPeriod,
} from '../accounts/card-period';
import { buildAccounts, maskAccountSummary } from '../accounts/view';
import { maskTransferGroup, type TransferGroup } from '../history/view';
import { testLocalizer } from '../i18n/testing';
import { MASKED_AMOUNT } from './mask';
import { maskLabelsDeep } from './mask-deep';
import type { ApiAccount } from './types';

const es = testLocalizer('es');
const m = MASKED_AMOUNT;

describe('"Ocultar montos" in views', () => {
  it('masks every amount in text, however deep, and leaves the rest alone', () => {
    const view = {
      title: 'Súper',
      amount: '-$80.00',
      count: 3,
      raw: '4000.00',
      day: '2026-11-07',
      rows: [{ hint: 'Quedan US$1,200.50 · 3 de 12', values: [1, 2] }],
      nested: { note: 'Disponible $3,891.68 de $77,000.00' },
      empty: null,
    };
    const masked = maskLabelsDeep(view);
    assert.deepEqual(masked, {
      title: 'Súper',
      amount: m,
      count: 3,
      raw: '4000.00',
      day: '2026-11-07',
      rows: [{ hint: `Quedan ${m} · 3 de 12`, values: [1, 2] }],
      nested: { note: `Disponible ${m} de ${m}` },
      empty: null,
    });
    // The view itself is untouched, and masking twice changes nothing.
    assert.equal(view.amount, '-$80.00');
    assert.deepEqual(maskLabelsDeep(masked), masked);
  });

  it('masks a card cycle, its headline too, and keeps the form drafts and shares', () => {
    const api: ApiCardPeriod = {
      id: 'c1:2026-11-07',
      accountId: 'c1',
      periodStart: '2026-10-08T00:00:00.000Z',
      statementDate: '2026-11-07T00:00:00.000Z',
      paymentDueDate: '2026-11-27T00:00:00.000Z',
      balanceAtStatement: 7000,
      pendingInstallments: 0,
      installmentsInCycle: 0,
      installmentBalance: 0,
      cashBalance: 7000,
      installments: [],
      noInterestPayment: 7000,
      minimumPayment: null,
      paid: 3000,
      remaining: 4000,
      status: 'due',
      fromStatement: false,
      connected: false,
      interestEstimate: null,
      interestRecorded: false,
      interestCategoryId: 'interest',
      interestRateAnnual: 36,
      currency: 'MXN',
    };
    const view = maskCardPeriodView(toCardPeriodView(api, '2026-11-20', es));
    assert.equal(view.headline, `Paga ${m} antes del 27 nov`);
    assert.equal(view.balance, m);
    assert.equal(view.paid, m);
    assert.equal(view.remaining, m);
    assert.equal(view.remainingAmount, 4000);
    assert.equal(view.progress, 43);
    assert.equal(view.range, '8 oct – 7 nov');
    assert.equal(view.pay?.amount, '4000.00');
  });

  const accounts = (): ReturnType<typeof buildAccounts> => {
    const account = (overrides: Partial<ApiAccount>): ApiAccount => ({
      id: 'a',
      name: 'Cuenta',
      type: 'debit',
      currency: 'MXN',
      balanceCurrent: 0,
      archived: false,
      metadata: null,
      creditCardTerms: null,
      ...overrides,
    });
    return buildAccounts(
      [
        account({ id: 'nomina', name: 'Nómina', balanceCurrent: 1500 }),
        account({
          id: 'explora',
          name: 'Explora',
          type: 'credit',
          balanceCurrent: -7700,
          metadata: { bank: null, last4: null, creditLimit: 77000 },
          creditCardTerms: {
            statementDay: 16,
            paymentDueDay: 9,
            interestRateAnnual: null,
          },
        }),
      ],
      [],
      es,
    );
  };

  it("masks an account's balance and available credit, keeping its numbers", () => {
    const card = accounts().find((a) => a.id === 'explora')!;
    const masked = maskAccountSummary(card);
    assert.equal(masked.balance, m);
    assert.equal(masked.credit?.available, m);
    assert.equal(masked.amount, card.amount);
    assert.equal(masked.label, card.label);
  });

  it('masks the balance list, the credit line included, keeping the used share', () => {
    const groups = maskAccountBalanceList(
      buildAccountBalanceList(accounts(), '2026-11-16', es),
    );
    const card = groups[0]!.rows[0]!;
    assert.equal(card.amount, m);
    assert.equal(card.creditLine?.includes('$7'), false);
    assert.equal(card.creditLine?.split(m).length, 3);
    assert.equal(card.usedPercent, 10);
    assert.match(card.nextPayment ?? '', /9 dic/);
    assert.equal(groups[1]!.rows[0]!.amount, m);
  });

  it('masks "Todas las cuentas" and drops its chart values', () => {
    const overview = maskOverviewTimeline(
      buildOverviewTimeline(
        {
          currency: 'MXN',
          accounts: 2,
          days: [
            {
              date: '2026-11-03T00:00:00.000Z',
              availableOpening: 1050,
              availableClosing: 850,
              debtOpening: 300,
              debtClosing: 500,
              movements: 3,
              complete: true,
            },
          ],
        },
        { day: null, today: '2026-11-03', hasCards: true },
        es,
      )!,
    );
    assert.equal(overview.availableClosing, m);
    assert.equal(overview.debtClosing, m);
    assert.equal(overview.movements, 3);
    assert.deepEqual(overview.available, { values: [], amounts: [] });
    assert.deepEqual(overview.debt, { values: [], amounts: [] });
  });

  it('masks a transfer card and both its sides', () => {
    const side = {
      id: 's',
      title: 'Traspaso',
      amount: '-$1,000.00',
      value: 1000,
    } as unknown as TransferGroup['out'];
    const group = {
      kind: 'transfer',
      key: 'transfer:t',
      transferId: 't',
      cardPayment: false,
      title: 'Transferencia',
      route: 'BBVA → Nu',
      amount: '$1,000.00',
      status: 'completed',
      out: side,
      in: { ...side, amount: '+$1,000.00' },
      outLabel: 'Sale de BBVA',
      inLabel: 'Entra a Nu',
    } as TransferGroup;
    const masked = maskTransferGroup(group);
    assert.equal(masked.amount, m);
    assert.equal(masked.out.amount, m);
    assert.equal(masked.in.amount, m);
    assert.equal(masked.in.value, 1000);
    assert.equal(masked.route, 'BBVA → Nu');
  });
});
