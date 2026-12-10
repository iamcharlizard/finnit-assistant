import { strict as assert } from 'node:assert';
import { describe, it } from 'node:test';

import {
  billedInstallments,
  buildCardInstallmentInput,
  installmentDays,
  purchaseDayFor,
  validateCardInstallmentForm,
} from '../debts/card-installments';
import {
  emptyManualAccountForm,
  msiPreview,
  msiRowToCardInstallmentForm,
  openingBalance,
  validateMsiRow,
  validateWizardStep,
  type ManualAccountForm,
} from './form';

const card = (patch: Partial<ManualAccountForm>): ManualAccountForm => ({
  ...emptyManualAccountForm(),
  type: 'credit',
  bankChoice: 'BBVA',
  debt: '10,000',
  creditLimit: '50000',
  statementDay: '20',
  paymentDueDay: '10',
  ...patch,
});
const tv = {
  name: 'Pantalla',
  monthly: '500',
  totalMonths: '12',
  monthsLeft: '12',
};

describe('card "Compras a meses en curso"', () => {
  it('opens with the typed debt when it already includes the installments', () => {
    assert.equal(openingBalance(card({ msiRows: [tv] })), -10000);
    assert.deepEqual(msiPreview(card({ msiRows: [tv] })), {
      remaining: 6000,
      withoutMsi: 4000,
      total: 10000,
    });
  });

  it('adds what is left when the debt does not include them', () => {
    const form = card({
      msiRows: [tv, { ...tv, monthly: '250.5', monthsLeft: '2' }],
      msiIncluded: false,
    });
    assert.equal(openingBalance(form), -16501);
    assert.deepEqual(msiPreview(form), {
      remaining: 6501,
      withoutMsi: 10000,
      total: 16501,
    });
    assert.equal(msiPreview(card({})), null);
  });

  it('validates each row and the step', () => {
    assert.deepEqual(validateMsiRow(tv), {});
    assert.deepEqual(
      validateMsiRow({
        name: ' ',
        monthly: '0',
        totalMonths: '61',
        monthsLeft: '0',
      }),
      {
        name: 'nameRequired',
        monthly: 'monthly',
        totalMonths: 'totalMonths',
        monthsLeft: 'monthsLeft',
      },
    );
    assert.equal(
      validateMsiRow({ ...tv, monthsLeft: '13' }).monthsLeft,
      'monthsLeft',
    );
    assert.equal(
      validateWizardStep(card({ msiRows: [{ ...tv, name: '' }] }), 'money').msi,
      'msiRows',
    );
    // 6,000 left can't fit in a debt of 5,000 that "includes" it.
    assert.equal(
      validateWizardStep(card({ debt: '5000', msiRows: [tv] }), 'money').msi,
      'msiAboveDebt',
    );
    assert.equal(
      validateWizardStep(
        card({ debt: '5000', msiRows: [tv], msiIncluded: false }),
        'money',
      ).msi,
      undefined,
    );
    assert.deepEqual(validateWizardStep(card({ msiRows: [tv] }), 'money'), {});
  });

  it('turns a row into a card purchase in installments in the balance', () => {
    const terms = { statementDay: 20, paymentDueDay: 10 };
    const today = '2026-12-09';
    const form = msiRowToCardInstallmentForm(
      { ...tv, monthsLeft: '8' },
      { accountId: 'card', terms, today },
    );
    assert.equal(form.principal, '6000.00');
    assert.equal(form.months, '12');
    assert.equal(form.installmentsPaid, '4');
    assert.equal(form.cardBalance, 'included');
    assert.deepEqual(validateCardInstallmentForm(form, { today }), {});
    // Its days bill exactly the 4 installments already billed.
    assert.equal(billedInstallments(form.purchaseDate, 12, terms, today), 4);
    const input = buildCardInstallmentInput(form);
    assert.deepEqual(
      {
        loanType: input.loanType,
        principal: input.principal,
        installmentsTotal: input.installmentsTotal,
        installmentsPaid: input.installmentsPaid,
        totalToRepay: input.totalToRepay,
        cardBalance: input.cardBalance,
        linkedAccountId: input.linkedAccountId,
      },
      {
        loanType: 'card_installments',
        principal: 6000,
        installmentsTotal: 12,
        installmentsPaid: 4,
        totalToRepay: 6000,
        cardBalance: 'included',
        linkedAccountId: 'card',
      },
    );
  });

  it('sends cardBalance only for a purchase without its expense or reversal', () => {
    const form = msiRowToCardInstallmentForm(tv, {
      accountId: 'card',
      terms: null,
      today: '2026-12-09',
    });
    assert.equal(
      buildCardInstallmentInput({ ...form, cardBalance: 'add' }).cardBalance,
      'add',
    );
    assert.equal(
      buildCardInstallmentInput({ ...form, cardBalance: null }).cardBalance,
      undefined,
    );
    assert.equal(
      buildCardInstallmentInput({ ...form, purchaseTransactionId: 'txn' })
        .cardBalance,
      undefined,
    );
    assert.equal(
      buildCardInstallmentInput({ ...form, reversalTransactionId: 'txn' })
        .cardBalance,
      undefined,
    );
  });
});

describe('purchaseDayFor', () => {
  const terms = { statementDay: 20, paymentDueDay: 10 };

  it('bills exactly the installments already billed, on every day of a cycle', () => {
    for (const today of [
      '2026-12-09',
      '2026-12-20',
      '2026-12-21',
      '2026-01-31',
      '2026-03-01',
    ]) {
      for (const billed of [0, 1, 4, 11, 12]) {
        const day = purchaseDayFor({ billed, terms, today });
        assert.ok(day <= today, `${day} after ${today}`);
        if (billed === 0 && today.endsWith('-20')) continue; // a cut-off day bills it
        assert.equal(
          billedInstallments(day, 12, terms, today),
          billed,
          `${billed} billed by ${today} from ${day}`,
        );
      }
    }
  });

  it('starts the first installment cycle the day after a cut-off', () => {
    // 4 billed by Dec 9: cut-offs Aug 20 … Nov 20; purchase in Jul 21 – Aug 20.
    assert.equal(
      purchaseDayFor({ billed: 4, terms, today: '2026-12-09' }),
      '2026-07-21',
    );
    assert.equal(installmentDays('2026-07-21', 1, terms)[0], '2026-08-20');
  });

  it('works without the card terms', () => {
    assert.equal(
      purchaseDayFor({ billed: 3, terms: null, today: '2026-12-09' }),
      '2026-09-09',
    );
    assert.equal(billedInstallments('2026-09-09', 12, null, '2026-12-09'), 3);
    assert.equal(
      purchaseDayFor({ billed: 0, terms: null, today: '2026-12-09' }),
      '2026-12-09',
    );
  });
});
