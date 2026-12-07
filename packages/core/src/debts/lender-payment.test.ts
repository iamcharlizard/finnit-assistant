import { strict as assert } from 'node:assert';
import { describe, it } from 'node:test';

import { testLocalizer } from '../i18n/testing';
import {
  chargeDueDates,
  chargeDueInput,
  chargeDueOf,
  chargeWhenChoices,
  validateChargeDue,
} from './charge-due';
import {
  buildChargeInput,
  newChargeForm,
  validateChargeForm,
} from './charge-form';
import {
  existingMovementPayment,
  lenderItemConcept,
  lenderPaymentForExpense,
  lenderReopenView,
  previewLenderReopen,
  reopenLenderPaymentInput,
  lenderPaymentErrorKey,
  lenderPaymentInput,
  lenderPaymentView,
  pickReceiver,
  preselectedItems,
  previewLenderPayment,
  type ApiLenderPaymentItems,
} from './lender-payment';
import { buildLoanInput, newLoanForm, validateLoanForm } from './loan-form';

const es = testLocalizer('es');
const today = '2026-12-06';

const data: ApiLenderPaymentItems = {
  contactId: 'oscar',
  lenderName: 'Oscar',
  totalDue: 3600,
  loans: [
    {
      debtId: 'a',
      name: 'Préstamo de Oscar',
      balance: 3000,
      extra: 0,
      items: [
        {
          id: 'renta#1',
          kind: 'installment',
          debtId: 'a',
          chargeId: 'renta',
          description: 'Renta',
          number: 1,
          of: 1,
          dueDate: '2026-12-15T00:00:00.000Z',
          amount: 1000,
          paid: 0,
          due: 1000,
          overdue: false,
        },
        {
          id: 'first#1',
          kind: 'installment',
          debtId: 'a',
          chargeId: 'first',
          description: null,
          number: 1,
          of: 1,
          dueDate: null,
          amount: 2000,
          paid: 0,
          due: 2000,
          overdue: false,
        },
      ],
    },
    {
      debtId: 'b',
      name: 'Tarjeta de Oscar',
      balance: 600,
      extra: 0,
      items: [
        {
          id: 'lav#1',
          kind: 'installment',
          debtId: 'b',
          chargeId: 'lav',
          description: 'Lavadora',
          number: 1,
          of: 3,
          dueDate: '2026-12-02T00:00:00.000Z',
          amount: 200,
          paid: 50,
          due: 150,
          overdue: true,
        },
        {
          id: 'lav#2',
          kind: 'installment',
          debtId: 'b',
          chargeId: 'lav',
          description: 'Lavadora',
          number: 2,
          of: 3,
          dueDate: '2027-01-02T00:00:00.000Z',
          amount: 200,
          paid: 0,
          due: 200,
          overdue: false,
        },
      ],
    },
  ],
};

describe('lender payment view', () => {
  const view = lenderPaymentView(data, es);

  it('titles the dialog with the person and what is owed', () => {
    assert.equal(view.title, 'Pagar a Oscar');
    assert.match(view.owedLabel, /^Te falta \$3,600\.00/);
  });

  it('labels each item: date or no deadline, concept, what is left, a partial bar', () => {
    const [renta, first] = view.loans[0]!.items;
    assert.equal(first!.dateLabel, 'Sin fecha límite');
    assert.equal(first!.concept, 'Préstamo de Oscar');
    assert.equal(renta!.concept, 'Renta');
    const lav = view.loans[1]!.items[0]!;
    assert.equal(lav.concept, 'Lavadora 01/03');
    assert.match(lav.dueLabel, /^Falta \$150\.00/);
    assert.ok(lav.paidLabel?.startsWith('Pagado $50.00 de $200.00'));
    assert.equal(lav.progress, 0.25);
    assert.equal(lav.overdue, true);
  });

  it('preticks the loan items of a scheduled payment', () => {
    assert.deepEqual(
      preselectedItems(view, {
        debtId: 'b',
        dueDate: '2027-01-02T00:00:00.000Z',
      }),
      ['lav#2'],
    );
  });
});

describe('lender payment preview', () => {
  const view = lenderPaymentView(data, es);

  it('covers the ticked items in date order', () => {
    const preview = previewLenderPayment(
      view,
      { amount: 1150, picked: ['renta#1', 'lav#1'] },
      es,
    );
    assert.equal(preview.canSave, true);
    assert.equal(preview.covers, 1150);
    assert.deepEqual(Object.keys(preview.results), ['lav#1', 'renta#1']);
    assert.equal(preview.results['lav#1']!.progressAfter, 1);
  });

  it('leaves the last ticked one paid in part when short', () => {
    const preview = previewLenderPayment(
      view,
      { amount: 650, picked: ['renta#1', 'lav#1'] },
      es,
    );
    assert.equal(preview.partialId, 'renta#1');
    assert.equal(preview.results['renta#1']!.progressAfter, 0.5);
    assert.match(preview.note!, /^Faltan \$500\.00/);
  });

  it('asks where the surplus goes, then gives it to the receiver', () => {
    const asks = previewLenderPayment(
      view,
      { amount: 500, picked: ['lav#1'] },
      es,
    );
    assert.equal(asks.needsReceiver, true);
    assert.equal(asks.canSave, false);
    assert.match(asks.note!, /^Sobran \$350\.00/);
    assert.deepEqual(asks.receiverIds, ['renta#1', 'first#1', 'lav#2']);
    const given = previewLenderPayment(
      view,
      { amount: 500, picked: ['lav#1'], receiverId: 'renta#1' },
      es,
    );
    assert.equal(given.canSave, true);
    assert.equal(given.results['renta#1']!.amount, 350);
    const overflow = previewLenderPayment(
      view,
      { amount: 500, picked: ['lav#1'], receiverId: 'lav#2' },
      es,
    );
    assert.equal(overflow.error, 'receiverOverflow');
    assert.deepEqual(pickReceiver(['lav#1'], 'lav#2'), {
      picked: ['lav#1', 'lav#2'],
      receiverId: null,
    });
  });

  it('nothing ticked is an abono, oldest first; more than owed is refused', () => {
    const abono = previewLenderPayment(view, { amount: 300, picked: [] }, es);
    assert.equal(abono.mode, 'abono');
    assert.equal(
      abono.note,
      'Se abona al saldo, empezando por lo más antiguo.',
    );
    assert.deepEqual(Object.keys(abono.results), ['lav#1', 'renta#1']);
    assert.equal(
      previewLenderPayment(view, { amount: 5000, picked: [] }, es).error,
      'overBalance',
    );
    assert.equal(
      previewLenderPayment(view, { amount: null, picked: [] }, es).error,
      'amountRequired',
    );
  });

  it('builds the input and maps API errors', () => {
    assert.deepEqual(
      lenderPaymentInput(
        { contactId: 'oscar' },
        {
          accountId: 'acc',
          amount: 500,
          date: today,
          picked: ['lav#1'],
          receiverId: 'renta#1',
        },
      ),
      {
        contactId: 'oscar',
        accountId: 'acc',
        amount: 500,
        date: today,
        itemIds: ['lav#1'],
        receiverId: 'renta#1',
      },
    );
    assert.equal(
      lenderPaymentErrorKey({
        message:
          '300 is left after the chosen payments: choose the payment that receives it',
      }),
      'debts.lenderPayment.errors.needsReceiver',
    );
    assert.equal(
      lenderPaymentErrorKey({ code: 'DEBT_OVERPAYMENT' }),
      'debts.lenderPayment.errors.overBalance',
    );
    assert.equal(lenderPaymentErrorKey(new Error('boom')), null);
  });
});

describe('when to pay a personal loan amount', () => {
  it('offers months only with the lender card and lists its dates', () => {
    assert.deepEqual(chargeWhenChoices('cash'), ['none', 'date']);
    assert.deepEqual(chargeWhenChoices('credit_card'), [
      'none',
      'date',
      'months',
    ]);
    const months = {
      when: 'months' as const,
      dueDate: '',
      paymentDay: '31',
      firstMonth: '2027-01',
    };
    assert.deepEqual(chargeDueDates(months, 3), [
      '2027-01-31',
      '2027-02-28',
      '2027-03-31',
    ]);
    assert.deepEqual(chargeDueInput(months), {
      paymentDay: 31,
      firstPaymentDate: '2027-01-01',
    });
    assert.deepEqual(
      chargeDueInput({ ...months, when: 'date', dueDate: '2026-12-15' }),
      { dueDate: '2026-12-15' },
    );
  });

  it('validates the deadline, the payment day and the first month', () => {
    assert.deepEqual(
      validateChargeDue(
        { when: 'date', dueDate: '2026-11-01', paymentDay: '', firstMonth: '' },
        { date: today },
      ),
      {
        dueDate: 'dueDateBeforeDate',
      },
    );
    assert.deepEqual(
      validateChargeDue(
        {
          when: 'months',
          dueDate: '',
          paymentDay: '32',
          firstMonth: '2026-12',
        },
        { date: today, method: 'cash' },
      ),
      { when: 'monthsNeedCard', paymentDay: 'paymentDayInvalid' },
    );
    assert.deepEqual(
      validateChargeDue(
        { when: 'months', dueDate: '', paymentDay: '2', firstMonth: '2026-12' },
        { date: today, method: 'credit_card' },
      ),
      { firstMonth: 'firstMonthBeforeDate' },
    );
  });

  it('reads a stored charge back', () => {
    const base = { date: '2026-11-01T00:00:00.000Z', schedule: [] };
    assert.equal(
      chargeDueOf({
        ...base,
        installments: null,
        firstPaymentDate: null,
        paymentDay: null,
      }).when,
      'none',
    );
    assert.deepEqual(
      chargeDueOf({
        ...base,
        installments: 1,
        firstPaymentDate: '2026-12-15T00:00:00.000Z',
        paymentDay: null,
      }),
      {
        when: 'date',
        dueDate: '2026-12-15',
        paymentDay: '',
        firstMonth: '2026-12',
      },
    );
    assert.deepEqual(
      chargeDueOf({
        ...base,
        installments: 6,
        firstPaymentDate: '2026-12-02T00:00:00.000Z',
        paymentDay: 2,
      }),
      {
        when: 'months',
        dueDate: '',
        paymentDay: '2',
        firstMonth: '2026-12',
      },
    );
  });

  it('sends a charge with a deadline or at months', () => {
    const base = {
      ...newChargeForm(
        { loanType: 'personal', installmentAmount: null },
        today,
      ),
      principal: '1000',
      destination: 'purchase' as const,
      lendingMethod: 'credit_card' as const,
    };
    assert.equal(base.when, 'none');
    const dated = {
      ...base,
      when: 'date' as const,
      dueDate: '2026-12-15',
      installments: '4',
    };
    assert.deepEqual(
      validateChargeForm(dated, { today, needsInstallments: false }),
      {},
    );
    const input = buildChargeInput(dated, 'debt');
    assert.equal(input.dueDate, '2026-12-15');
    assert.equal(input.installments, undefined);
    const months = {
      ...base,
      when: 'months' as const,
      paymentDay: '2',
      firstMonth: '2027-01',
    };
    assert.deepEqual(
      validateChargeForm(months, { today, needsInstallments: false }),
      { installments: 'installmentsRequired' },
    );
    const built = buildChargeInput({ ...months, installments: '6' }, 'debt');
    assert.deepEqual(
      [built.installments, built.paymentDay, built.firstPaymentDate],
      [6, 2, '2027-01-01'],
    );
  });

  it("sends a new personal loan's first amount terms", () => {
    const form = {
      ...newLoanForm('personal', today),
      name: 'Préstamo de Oscar',
      principal: '600',
      destination: 'purchase' as const,
      lendingMethod: 'credit_card' as const,
      when: 'months' as const,
      installments: '3',
      paymentDay: '31',
      firstMonth: '2027-01',
    };
    assert.deepEqual(validateLoanForm(form, { today }), {});
    assert.deepEqual(buildLoanInput(form).initialTerms, {
      paymentDay: 31,
      firstPaymentDate: '2027-01-01',
      installments: 3,
      interestMode: 'total_amount',
    });
    const dated = { ...form, when: 'date' as const, dueDate: '' };
    assert.deepEqual(validateLoanForm(dated, { today }), {
      dueDate: 'dueDateRequired',
    });
    assert.equal(
      buildLoanInput({ ...form, when: 'none' }).initialTerms,
      undefined,
    );
  });
});

describe('an expense already recorded as the payment', () => {
  it('sends the movement instead of account, amount and date', () => {
    assert.deepEqual(
      lenderPaymentInput(
        { contactId: 'oscar' },
        { transactionId: 't1', picked: ['lav#2'], receiverId: 'first#1' },
      ),
      {
        contactId: 'oscar',
        transactionId: 't1',
        itemIds: ['lav#2'],
        receiverId: 'first#1',
      },
    );
  });

  it('previews with its fixed amount and says which movement it is', () => {
    const movement = existingMovementPayment(
      {
        id: 't1',
        amount: -400,
        currency: 'MXN',
        accountId: 'a1',
        txnDate: '2026-12-05T00:00:00.000Z',
      },
      es,
    );
    assert.equal(movement.amount, 400);
    assert.equal(movement.date, '2026-12-05');
    assert.match(movement.label, /\$400\.00/);
    const view = lenderPaymentView(data, es);
    const preview = previewLenderPayment(
      view,
      { amount: movement.amount, picked: ['lav#2'], receiverId: 'first#1' },
      es,
    );
    assert.equal(preview.canSave, true);
    assert.equal(preview.results['first#1']?.amount, 200);
  });
});

describe('"Es el pago de…" for a personal loan', () => {
  const payment = { debtId: 'b', dueDate: '2027-01-02' };
  const expense = { amount: 200, accountId: 'a1', date: '2026-12-20' };

  it('records the exact amount on that payment', () => {
    const plan = lenderPaymentForExpense(
      { contactId: 'oscar' },
      data,
      payment,
      { ...expense, categoryId: 'c1' },
    );
    assert.deepEqual(plan, {
      kind: 'record',
      input: {
        contactId: 'oscar',
        accountId: 'a1',
        amount: 200,
        date: '2026-12-20',
        categoryId: 'c1',
        itemIds: ['lav#2'],
      },
    });
  });

  it('opens "Pagar a Oscar" prefilled for any other amount', () => {
    const plan = lenderPaymentForExpense(
      { contactId: 'oscar' },
      data,
      payment,
      {
        ...expense,
        amount: 500,
      },
    );
    assert.deepEqual(plan, {
      kind: 'needsLenderDialog',
      prefill: {
        target: { contactId: 'oscar' },
        lenderName: 'Oscar',
        amount: 500,
        accountId: 'a1',
        date: '2026-12-20',
        categoryId: null,
        picked: ['lav#2'],
      },
    });
  });
});

describe('reopening a lender payment', () => {
  const options = {
    reopenedIds: ['renta#1'],
    freed: 300,
    receivers: {
      ...data,
      loans: data.loans.map((loan) => ({
        ...loan,
        items: loan.items.filter((i) => i.id !== 'renta#1'),
      })),
    },
  };

  it('says what moves and to whom', () => {
    const view = lenderReopenView(options, es);
    assert.equal(view.nothingToMove, false);
    assert.match(view.note, /\$300\.00/);
    assert.match(view.note, /Oscar/);
    assert.deepEqual(
      view.receivers.items.map((i) => i.id),
      ['first#1', 'lav#1', 'lav#2'],
    );
    const empty = lenderReopenView({ ...options, freed: 0 }, es);
    assert.equal(empty.nothingToMove, true);
    assert.equal(previewLenderReopen(empty, { picked: [] }, es).canSave, true);
  });

  it('moves it to the receiver, oldest first, or asks for another one', () => {
    const view = lenderReopenView(options, es);
    const toFirst = previewLenderReopen(
      view,
      { picked: [], receiverId: 'first#1' },
      es,
    );
    assert.equal(toFirst.canSave, true);
    assert.equal(toFirst.results['first#1']?.amount, 300);
    const overflow = previewLenderReopen(
      view,
      { picked: [], receiverId: 'lav#2' },
      es,
    );
    assert.equal(overflow.error, 'receiverOverflow');
    assert.equal(overflow.needsReceiver, true);
    assert.match(overflow.note!, /\$100\.00/);
    const oldest = previewLenderReopen(view, { picked: [] }, es);
    assert.equal(oldest.canSave, true);
    assert.deepEqual(
      Object.entries(oldest.results).map(([id, r]) => [id, r.amount]),
      [
        ['lav#1', 150],
        ['lav#2', 150],
      ],
    );
    assert.match(oldest.note!, /más antiguos/);
    const both = previewLenderReopen(
      view,
      { picked: ['lav#2'], receiverId: 'first#1' },
      es,
    );
    assert.equal(both.results['first#1']?.amount, 100);
    const nowhere = previewLenderReopen(
      lenderReopenView(
        { ...options, receivers: { ...options.receivers, loans: [] } },
        es,
      ),
      { picked: [] },
      es,
    );
    assert.equal(nowhere.error, 'nothingToReceive');
    assert.deepEqual(
      reopenLenderPaymentInput('renta#1', {
        picked: [],
        receiverId: 'first#1',
      }),
      { itemId: 'renta#1', itemIds: [], receiverId: 'first#1' },
    );
  });

  it('maps the reopen errors', () => {
    assert.equal(
      lenderPaymentErrorKey({
        code: 'LENDER_PAYMENT_SPLIT',
        reason: 'nothingToReceive',
      }),
      'debts.lenderPayment.errors.nothingToReceive',
    );
    assert.equal(
      lenderPaymentErrorKey({ code: 'LENDER_REOPEN_REQUIRED' }),
      'debts.lenderPayment.errors.reopenRequired',
    );
  });

  it('names an item as lists do', () => {
    assert.equal(
      lenderItemConcept(
        { kind: 'installment', description: 'Lavadora', number: 2, of: 6 },
        'Tarjeta',
      ),
      'Lavadora 02/06',
    );
    assert.equal(
      lenderItemConcept(
        { kind: 'installment', description: null, number: 1, of: 1 },
        'Préstamo de Oscar',
      ),
      'Préstamo de Oscar',
    );
  });
});
