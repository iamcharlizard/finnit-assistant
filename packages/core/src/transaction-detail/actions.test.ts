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
  canLinkLoan: false,
  loan: null,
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
});
