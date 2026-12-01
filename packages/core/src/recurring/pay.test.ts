import { strict as assert } from 'node:assert';
import { describe, it } from 'node:test';

import { testLocalizer } from '@finnit/core/i18n/testing';
import { emptyEntryDraft } from '@finnit/core/new-entry/form';
import type { CreateTransactionPayload } from '@finnit/core/new-entry/form';
import {
  createPaymentExpense,
  paymentMatchFor,
  payableOptions,
  prefillForPayment,
  type PayableOption,
} from './pay';
import type { ApiRecurringExpense, ApiRecurringPayment } from './types';

const es = testLocalizer('es');
const TODAY = '2026-12-10';

function expense(over: Partial<ApiRecurringExpense> = {}): ApiRecurringExpense {
  return {
    id: 'e1',
    name: 'Netflix',
    kind: 'subscription',
    trackingMode: 'manual',
    frequency: 'monthly',
    interval: 1,
    startDate: '2026-01-12T00:00:00.000Z',
    endDate: null,
    amount: 299,
    isVariableAmount: false,
    currency: 'MXN',
    accountId: 'a1',
    categoryId: 'c1',
    merchantPattern: null,
    installmentsTotal: null,
    installmentsPaid: 0,
    active: true,
    notes: null,
    nextDueDate: null,
    monthlyCost: 299,
    debtId: null,
    ...over,
  } as ApiRecurringExpense;
}

function payment(over: Partial<ApiRecurringPayment> = {}): ApiRecurringPayment {
  return {
    dueDate: '2026-12-12T00:00:00.000Z',
    expectedAmount: 299,
    occurrenceId: 'o1',
    status: 'upcoming',
    transactionId: null,
    recurringExpense: expense(),
    ...over,
  };
}

describe('payable payments', () => {
  it('lists open payments and those paid without an expense, closest first', () => {
    const options = payableOptions(
      [
        payment({ occurrenceId: 'far', dueDate: '2026-12-30T00:00:00.000Z' }),
        payment({
          occurrenceId: 'near',
          dueDate: '2026-12-09T00:00:00.000Z',
          status: 'missed',
        }),
        payment({ occurrenceId: 'byHand', status: 'paid' }),
        payment({
          occurrenceId: 'linked',
          status: 'paid',
          transactionId: 't1',
        }),
        payment({ occurrenceId: 'skipped', status: 'skipped' }),
        payment({ occurrenceId: null, status: null }),
        payment({
          occurrenceId: 'loanByHand',
          status: 'paid',
          recurringExpense: expense({ debtId: 'd1' }),
        }),
      ],
      TODAY,
      es,
    );
    assert.deepEqual(
      options.map((o) => o.occurrenceId),
      ['near', 'byHand', 'far'],
    );
    assert.equal(options[1]!.paidWithoutExpense, true);
    assert.equal(options[0]!.label, 'Netflix · 9 dic');
  });

  it('fills the expense form with the payment', () => {
    const [option] = payableOptions([payment()], TODAY, es);
    const draft = prefillForPayment(option!, emptyEntryDraft('expense', TODAY));
    assert.equal(draft.amount, '299.00');
    assert.equal(draft.accountId, 'a1');
    assert.equal(draft.categoryId, 'c1');
    assert.equal(draft.categoryPicked, true);
    assert.equal(draft.merchant, 'Netflix');
    assert.equal(draft.pays, 'o1');
    // What the user already typed stays.
    const typed = prefillForPayment(option!, {
      ...emptyEntryDraft('expense', TODAY),
      amount: '310',
      accountId: 'a2',
    });
    assert.equal(typed.amount, '310');
    assert.equal(typed.accountId, 'a2');
  });
});

describe('createPaymentExpense', () => {
  const payload: CreateTransactionPayload = {
    accountId: 'a1',
    type: 'expense',
    amount: 299,
    currency: 'MXN',
    txnDate: TODAY,
    merchantName: 'Netflix',
    description: null,
    categoryId: 'c1',
  };

  it('creates the expense and marks the recurring payment paid with it', async () => {
    const calls: [string, Record<string, unknown> | undefined][] = [];
    const run = async <T>(
      query: string,
      variables?: Record<string, unknown>,
    ) => {
      calls.push([query, variables]);
      return (
        query.includes('createTransaction')
          ? { createTransaction: { id: 't9' } }
          : {}
      ) as T;
    };
    const [option] = payableOptions([payment()], TODAY, es);
    const id = await createPaymentExpense(option!, payload, run);
    assert.equal(id, 't9');
    assert.match(calls[1]![0], /markRecurringPaymentPaid/);
    assert.deepEqual(calls[1]![1], { occurrenceId: 'o1', transactionId: 't9' });
  });

  it("records a loan's payment through the loan", async () => {
    const calls: [string, Record<string, unknown> | undefined][] = [];
    const run = async <T>(
      query: string,
      variables?: Record<string, unknown>,
    ) => {
      calls.push([query, variables]);
      return {} as T;
    };
    const option: PayableOption = {
      ...payableOptions([payment()], TODAY, es)[0]!,
      debtId: 'd1',
    };
    assert.equal(await createPaymentExpense(option, payload, run), null);
    assert.equal(calls.length, 1);
    assert.match(calls[0]![0], /recordDebtPayment/);
    assert.deepEqual(
      (calls[0]![1] as { input: Record<string, unknown> }).input,
      {
        debtId: 'd1',
        accountId: 'a1',
        amount: 299,
        date: TODAY,
        categoryId: 'c1',
        occurrenceIds: ['o1'],
        surplus: 'balance',
      },
    );
  });
});

describe('paymentMatchFor', () => {
  const options = payableOptions(
    [
      payment(),
      payment({
        occurrenceId: 'o-gym',
        dueDate: '2026-12-01T00:00:00.000Z',
        expectedAmount: 600,
        recurringExpense: expense({
          id: 'e2',
          name: 'Smart Fit',
          merchantPattern: 'SMARTFIT',
        }),
      }),
    ],
    TODAY,
    es,
  );

  it('asks about the payment the expense names, near its date and amount', () => {
    assert.equal(
      paymentMatchFor(
        { amount: 299, currency: 'MXN', date: TODAY, text: 'Netflix' },
        options,
      )?.occurrenceId,
      'o1',
    );
    assert.equal(
      paymentMatchFor(
        { amount: 650, currency: 'MXN', date: TODAY, text: 'SMARTFIT POLANCO' },
        options,
      )?.occurrenceId,
      'o-gym',
    );
  });

  it('stays quiet for other names, currencies or amounts far off', () => {
    assert.equal(
      paymentMatchFor(
        { amount: 299, currency: 'MXN', date: TODAY, text: 'Oxxo' },
        options,
      ),
      null,
    );
    assert.equal(
      paymentMatchFor(
        { amount: 299, currency: 'USD', date: TODAY, text: 'Netflix' },
        options,
      ),
      null,
    );
    assert.equal(
      paymentMatchFor(
        { amount: 2000, currency: 'MXN', date: TODAY, text: 'Netflix' },
        options,
      ),
      null,
    );
  });
});
