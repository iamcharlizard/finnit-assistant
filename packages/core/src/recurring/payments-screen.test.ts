import { strict as assert } from 'node:assert';
import { describe, it } from 'node:test';

import { testLocalizer } from '@finnit/core/i18n/testing';
import { buildRecurringDetail, type RecurringDetailResult } from './detail';
import {
  applyPaymentFilters,
  DEFAULT_PAYMENT_FILTERS,
  parsePaymentFilters,
  paymentFilterParams,
} from './payment-filters';
import type { PaymentItem } from './view';

const es = testLocalizer('es');

function item(over: Partial<PaymentItem>): PaymentItem {
  return {
    key: 'k',
    occurrenceId: 'o',
    expenseId: 'e',
    name: 'Netflix',
    kind: 'subscription',
    trackingMode: 'manual',
    day: '2026-12-05',
    dateLabel: '',
    amount: 219,
    currency: 'MXN',
    amountLabel: '$219.00',
    accountLabel: 'Nómina',
    status: 'upcoming',
    overdue: false,
    open: true,
    paidWithoutExpense: false,
    reconcile: null,
    match: null,
    debtId: null,
    paidLabel: null,
    progress: 0,
    accountId: 'acc',
    categoryId: null,
    actions: ['pay', 'skip'],
    ...over,
  };
}

describe('payment filters', () => {
  const items = [
    item({ key: 'open' }),
    item({ key: 'paid', status: 'paid', open: false }),
    item({
      key: 'unlinked',
      status: 'paid',
      open: false,
      reconcile: 'unlinked',
    }),
    item({
      key: 'gym',
      name: 'Smart Fit',
      kind: 'membership',
      accountId: null,
      accountLabel: null,
    }),
  ];

  it('shows what is still to pay or to reconcile by default', () => {
    assert.deepEqual(
      applyPaymentFilters(items, DEFAULT_PAYMENT_FILTERS).map((i) => i.key),
      ['open', 'unlinked', 'gym'],
    );
    assert.equal(
      applyPaymentFilters(items, { ...DEFAULT_PAYMENT_FILTERS, showPaid: true })
        .length,
      4,
    );
  });

  it('narrows by name, kind and account (none for payments without one)', () => {
    const only = (patch: Partial<typeof DEFAULT_PAYMENT_FILTERS>) =>
      applyPaymentFilters(items, { ...DEFAULT_PAYMENT_FILTERS, ...patch }).map(
        (i) => i.key,
      );
    assert.deepEqual(only({ q: 'smart' }), ['gym']);
    assert.deepEqual(only({ kinds: ['membership'] }), ['gym']);
    assert.deepEqual(only({ accounts: ['none'] }), ['gym']);
  });

  it('round-trips through the URL', () => {
    const filters = parsePaymentFilters({
      q: 'net',
      paid: '1',
      kind: 'subscription,bogus',
      account: 'acc',
    });
    assert.deepEqual(filters, {
      q: 'net',
      showPaid: true,
      kinds: ['subscription'],
      accounts: ['acc'],
    });
    assert.deepEqual(paymentFilterParams(DEFAULT_PAYMENT_FILTERS), {
      q: undefined,
      paid: undefined,
      kind: undefined,
      account: undefined,
    });
  });
});

describe('recurring detail', () => {
  const data: RecurringDetailResult = {
    recurringExpense: {
      id: 'e',
      name: 'Spotify',
      kind: 'subscription',
      trackingMode: 'automatic',
      frequency: 'monthly',
      interval: 1,
      startDate: '2026-01-09T00:00:00.000Z',
      endDate: null,
      amount: 129,
      isVariableAmount: false,
      currency: 'MXN',
      originalAmount: 7.99,
      originalCurrency: 'USD',
      accountId: 'acc',
      categoryId: null,
      merchantPattern: 'SPOTIFY',
      installmentsTotal: null,
      installmentsPaid: 0,
      active: true,
      notes: null,
      nextDueDate: '2027-01-09T00:00:00.000Z',
      monthlyCost: 129,
      debtId: null,
    } as RecurringDetailResult['recurringExpense'],
    recurringExpenseOccurrences: [
      {
        id: 'o-jan',
        dueDate: '2027-01-09T00:00:00.000Z',
        expectedAmount: 129,
        status: 'upcoming',
        transactionId: null,
        chargedAmount: null,
      },
      {
        id: 'o-dec',
        dueDate: '2026-12-09T00:00:00.000Z',
        expectedAmount: 129,
        status: 'paid',
        transactionId: 't2',
        chargedAmount: 161.2,
      },
      {
        id: 'o-nov',
        dueDate: '2026-11-09T00:00:00.000Z',
        expectedAmount: 129,
        status: 'paid',
        transactionId: null,
        chargedAmount: null,
      },
    ],
    accounts: { edges: [] } as unknown as RecurringDetailResult['accounts'],
    categories: [],
  };

  it('charts what each month charged and lists the next payments', () => {
    const view = buildRecurringDetail(data, '2026-12-20', es);
    assert.equal(view.months.length, 12);
    const dec = view.months.at(-1)!;
    const nov = view.months.at(-2)!;
    assert.deepEqual(
      [dec.key, dec.amount, dec.charged, dec.share],
      ['2026-12', 161.2, true, 1],
    );
    assert.deepEqual(
      [nov.key, nov.amount, nov.charged],
      ['2026-11', 129, false],
    );
    assert.equal(view.upcoming.length, 1);
    assert.match(view.originalLabel ?? '', /7\.99/);
  });
});
