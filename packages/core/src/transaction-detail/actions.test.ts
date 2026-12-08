import { strict as assert } from 'node:assert';
import { describe, it } from 'node:test';

import { detailActionKeys } from './actions';

const plain = {
  inProcess: false,
  convertSource: null,
  canRecordCardPayment: false,
  counterpart: null,
  canLinkRecurring: false,
  recurring: null,
  canLinkCardInstallment: false,
  canLinkInstallmentsReversal: false,
  installmentsReversal: null,
  canLinkLoan: false,
  loan: null,
  loanUnlinks: [],
  installmentsPurchase: null,
  mergeable: false,
  bankDifference: null,
  turn: null,
  canCancel: false,
  cancelled: false,
  deleteBlock: null,
} as const;

describe('a movement detail’s actions', () => {
  it('always offers editing, and deleting unless something blocks it', () => {
    assert.deepEqual(detailActionKeys(plain), ['edit', 'delete']);
  });

  it('keeps the detail’s order, deleting last', () => {
    const keys = detailActionKeys({
      ...plain,
      inProcess: true,
      cancelled: true,
      mergeable: true,
      loan: { href: '/debts/1', label: 'Auto', occurrenceId: 'o1' },
      loanUnlinks: [{ occurrenceId: 'o1', debtId: 'd1', name: 'Auto' }],
      counterpart: {
        transactionId: 't2',
        label: 'Nu',
        transferId: 'tr',
        converted: true,
        route: 'Nu → BBVA',
        from: 'Nu',
        to: 'BBVA',
        side: 'out',
      },
    });
    assert.deepEqual(keys, [
      'edit',
      'applied',
      'undo',
      'unlinkLoan',
      'merge',
      'restore',
      'deleteTransfer',
      'delete',
    ]);
  });

  it('only unlinks a loan payment with a scheduled payment', () => {
    const keys = detailActionKeys({
      ...plain,
      loan: { href: '/debts/1', label: 'Auto', occurrenceId: null },
    });
    assert.ok(!keys.includes('unlinkLoan'));
  });

  it('links a credit as a paso a meses, or unlinks it', () => {
    assert.deepEqual(
      detailActionKeys({
        ...plain,
        canLinkCardInstallment: true,
        canLinkInstallmentsReversal: true,
      }),
      ['edit', 'linkCardInstallment', 'linkInstallmentsReversal', 'delete'],
    );
    const linked = detailActionKeys({
      ...plain,
      installmentsReversal: { debtId: 'd1', label: 'Regalo', href: '/x' },
    });
    assert.deepEqual(linked, ['edit', 'unlinkInstallmentsReversal', 'delete']);
  });

  it('unlinks a whole card purchase in installments instead of linking it', () => {
    assert.deepEqual(
      detailActionKeys({
        ...plain,
        installmentsPurchase: { debtId: 'd1', name: 'Tele', href: '/x' },
      }),
      ['edit', 'unlinkCardInstallment', 'delete'],
    );
  });
});
