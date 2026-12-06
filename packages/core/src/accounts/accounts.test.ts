import { strict as assert } from 'node:assert';
import { describe, it } from 'node:test';

import { accountDesign, accountLabel } from '@finnit/core/finance/accounts';
import { formatMoney } from '@finnit/core/finance/money';
import { toTransactionRow } from '@finnit/core/finance/transactions';
import type { ApiAccount, ApiTransaction } from '@finnit/core/finance/types';
import { testLocalizer } from '@finnit/core/i18n/testing';
import {
  CREATE_ACCOUNT_MUTATION,
  REMOVE_CREDIT_CARD_TERMS_MUTATION,
  SET_CREDIT_CARD_TERMS_MUTATION,
  UPDATE_ACCOUNT_MUTATION,
  accountErrorMessage,
  createManualAccount,
  isDuplicateNameError,
  saveAccountChanges,
  type GqlRunner,
} from './api';
import { OTHER_BANK, bankChoiceOf } from '@finnit/core/accounts/banks';
import {
  buildCreateAccountInput,
  buildCreditTermsInput,
  buildMetadataPatch,
  buildTermsChange,
  deriveAccountName,
  designInputOf,
  editFormOf,
  emptyManualAccountForm,
  openingBalance,
  parseAmount,
  uniqueAccountName,
  validateEdit,
  validateWizard,
  validateWizardStep,
  type AccountEditValues,
  type ManualAccountForm,
} from '@finnit/core/accounts/form';
import {
  buildAccountDetail,
  buildAccounts,
  digitsFromName,
  pickAccount,
} from '@finnit/core/accounts/view';

const es = testLocalizer('es');
const en = testLocalizer('en');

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

const form = (overrides: Partial<ManualAccountForm>): ManualAccountForm => ({
  ...emptyManualAccountForm(),
  ...overrides,
});

describe('accountLabel and accountDesign', () => {
  it('prefers the nickname and falls back to the name', () => {
    assert.equal(accountLabel({ name: 'BBVA Oro' }), 'BBVA Oro');
    assert.equal(
      accountLabel({ name: 'BBVA Oro', metadata: { nickname: ' Súper ' } }),
      'Súper',
    );
    assert.equal(
      accountLabel({ name: 'BBVA Oro', metadata: { nickname: '  ' } }),
      'BBVA Oro',
    );
  });

  it('reads valid colors only', () => {
    assert.equal(accountDesign({ metadata: null }), null);
    assert.deepEqual(
      accountDesign({
        metadata: { design: { primaryColor: '#00696e', secondaryColor: 'x' } },
      }),
      { primaryColor: '#00696E', secondaryColor: null },
    );
    assert.equal(
      accountDesign({ metadata: { design: { primaryColor: 'red' } } }),
      null,
    );
  });

  it('shows the nickname on transaction rows', () => {
    const tx: ApiTransaction = {
      id: 't',
      type: 'expense',
      amount: 80,
      currency: 'MXN',
      txnDate: '2026-10-12T12:00:00.000Z',
      description: 'Café',
      merchantName: null,
      displayName: 'Café',
      isPrivate: false,
      isPending: false,
      source: 'manual',
      accountId: 'a',
      account: {
        id: 'a',
        name: 'BBVA Crédito •1234',
        type: 'credit',
        metadata: { nickname: 'La del súper' },
      },
      category: null,
    };
    const row = toTransactionRow(tx, new Map(), es);
    assert.match(row.time, /^La del súper/);
  });
});

describe('buildAccounts', () => {
  const accounts = buildAccounts(
    [
      account({
        id: 'cash',
        type: 'cash',
        name: 'Efectivo',
        balanceCurrent: 300,
      }),
      account({
        id: 'deb',
        balanceCurrent: 5400,
        metadata: {
          bank: 'BBVA',
          last4: '1234',
          creditLimit: null,
          nickname: 'Nómina',
          design: { primaryColor: '#5B61C2', secondaryColor: '#00696E' },
        },
      }),
      account({
        id: 'tdc',
        type: 'credit',
        name: 'Oro',
        balanceCurrent: -12450,
        creditCardTerms: {
          statementDay: 20,
          paymentDueDay: 10,
          interestRateAnnual: 45.5,
        },
      }),
      account({ id: 'sav', type: 'savings', name: 'Apartado' }),
      account({ id: 'old', name: 'Vieja', archived: true }),
    ],
    [
      {
        institution: 'Banamex',
        accounts: [
          {
            accountId: 'tdc',
            name: 'Oro',
            mask: '8824',
            creditLimit: 20000,
            availableCredit: 7550,
          },
        ],
      },
    ],
    es,
  );

  it('groups credit, then debit and cash, then savings, with bank data', () => {
    assert.deepEqual(
      accounts.map((c) => [
        c.id,
        c.tier,
        c.maskedNumber,
        c.bankName,
        c.balance,
        c.linked,
      ]),
      [
        [
          'tdc',
          'CRÉDITO',
          '•••• •••• •••• 8824',
          'Banamex',
          '$12,450.00',
          true,
        ],
        ['cash', 'EFECTIVO', '', null, '$300.00', false],
        ['deb', 'DÉBITO', '•••• •••• •••• 1234', 'BBVA', '$5,400.00', false],
        ['sav', 'AHORRO', '', null, '$0.00', false],
      ],
    );
    assert.deepEqual(accounts[0]!.credit, {
      owed: 12450,
      limit: 20000,
      available: '$7,550.00',
    });
    assert.equal(pickAccount(accounts, 'deb')?.id, 'deb');
    assert.equal(pickAccount(accounts, 'nope')?.id, 'tdc');
  });

  it('uses the nickname and the custom design', () => {
    const deb = accounts.find((a) => a.id === 'deb')!;
    assert.equal(deb.label, 'Nómina');
    assert.equal(deb.nickname, 'Nómina');
    // No nickname: the card's title falls back to the bank.
    assert.equal(accounts.find((a) => a.id === 'tdc')!.nickname, null);
    assert.equal(deb.primaryColor, '#5B61C2');
    assert.equal(deb.secondaryColor, '#00696E');
    assert.deepEqual(deb.edit.design, {
      primaryColor: '#5B61C2',
      secondaryColor: '#00696E',
    });
  });

  it('draws "Efectivo" in the neutral look, without colors and without taking a turn', () => {
    const design = { primaryColor: '#9500CA', secondaryColor: null };
    const built = buildAccounts(
      [
        account({ id: 'nomina', type: 'debit', name: 'Nómina' }),
        account({
          id: 'cash',
          type: 'cash',
          name: 'Efectivo',
          isDefaultCash: true,
          metadata: { bank: null, last4: null, creditLimit: null, design },
        }),
        account({ id: 'otra', type: 'debit', name: 'Otra' }),
      ],
      [],
      es,
    );
    const cash = built.find((a) => a.id === 'cash')!;
    assert.equal(cash.variant, 'neutral');
    assert.equal(cash.primaryColor, null);
    // The debit accounts keep their turns as if "Efectivo" weren't there.
    assert.deepEqual(
      built.filter((a) => a.id !== 'cash').map((a) => a.variant),
      ['platinum', 'virtual'],
    );
  });

  it('takes the digits from the bank name when it sends no mask', () => {
    const [card] = buildAccounts(
      [
        account({
          id: 'explora',
          type: 'credit',
          name: 'Explora Banamex **037- MXN',
        }),
      ],
      [
        {
          institution: 'Banamex',
          accounts: [
            {
              accountId: 'explora',
              name: 'Explora Banamex **037- MXN',
              mask: null,
              creditLimit: null,
              availableCredit: null,
            },
          ],
        },
      ],
      es,
    );
    assert.equal(card!.last4, '037');
    assert.equal(card!.maskedNumber, '•••• •••• •••• 037');
    assert.equal(digitsFromName('Mi Cuenta ·8912'), null);
    assert.equal(digitsFromName('Priority **729- MXN'), '729');
  });

  it('hides archived accounts unless asked', () => {
    assert.ok(!accounts.some((a) => a.id === 'old'));
    const all = buildAccounts(
      [account({ id: 'old', archived: true })],
      [],
      es,
      {
        showArchived: true,
      },
    );
    assert.deepEqual(
      all.map((a) => [a.id, a.archived]),
      [['old', true]],
    );
  });

  const charge = (
    dueDate: string,
    expectedAmount: number,
    status: 'upcoming' | 'paid' | null = 'upcoming',
    currency = 'MXN',
  ) => ({ dueDate, expectedAmount, status, recurringExpense: { currency } });

  it('shows the limit, cut-off and payment dates and the rate', () => {
    const detail = buildAccountDetail(
      accounts[0]!,
      { today: '2026-10-14', recent: [], summary: null, pending: [] },
      es,
    );
    assert.equal(detail.limit, '$20,000.00');
    assert.equal(detail.usedPercent, 62);
    assert.deepEqual(detail.statementDate, {
      date: '20 oct',
      relative: 'En 6 días',
    });
    assert.deepEqual(detail.paymentDate, {
      date: '10 nov',
      relative: 'En 27 días',
    });
    assert.deepEqual(detail.facts, [{ label: 'Tasa anual', value: '45.5 %' }]);
    assert.equal(detail.historyHref, '/history?account=tdc');
  });

  it('projects the month end with the recurring payments still due', () => {
    const pending = [
      charge('2026-10-20T00:00:00.000Z', 199),
      charge('2026-10-25T00:00:00.000Z', 100, null), // reminder: counts
      charge('2026-10-22T00:00:00.000Z', 500, 'paid'),
      charge('2026-10-10T00:00:00.000Z', 50), // before today
      charge('2026-10-28T00:00:00.000Z', 10, 'upcoming', 'USD'),
    ];
    const credit = buildAccountDetail(
      accounts[0]!,
      { today: '2026-10-14', recent: [], summary: null, pending },
      es,
    );
    // A card's debt grows.
    assert.deepEqual(credit.projection, {
      amount: '$12,749.00',
      short: false,
      pendingCount: 2,
      pendingTotal: '$299.00',
    });

    // Cash ($300) goes below zero: the balance shrinks.
    const cash = buildAccountDetail(
      pickAccount(accounts, 'cash')!,
      {
        today: '2026-10-14',
        recent: [],
        summary: null,
        pending: [...pending, charge('2026-10-30T00:00:00.000Z', 101)],
      },
      es,
    );
    assert.equal(cash.projection.short, true);
    assert.equal(cash.projection.amount, formatMoney(-100, 'MXN', 'es'));
    assert.equal(cash.usedPercent, null);
    assert.equal(cash.statementDate, null);
  });
});

describe('manual account wizard', () => {
  it('parses amounts as people type them', () => {
    assert.equal(parseAmount('12,345.678'), 12345.68);
    assert.equal(parseAmount('$ 1,000'), 1000);
    assert.equal(parseAmount('.5'), 0.5);
    assert.equal(parseAmount('abc'), null);
    assert.equal(parseAmount(''), null);
  });

  it('validates each step', () => {
    assert.deepEqual(validateWizardStep(form({}), 'type'), {
      type: 'required',
    });
    assert.deepEqual(
      validateWizardStep(form({ type: 'credit', last4: '12a4' }), 'details'),
      { bank: 'bankRequired', last4: 'last4' },
    );
    assert.deepEqual(
      validateWizardStep(
        form({ type: 'debit', bankChoice: OTHER_BANK, bankOther: ' ' }),
        'details',
      ),
      { bank: 'bankRequired' },
    );
    // Cash has no bank; savings may not have one.
    assert.deepEqual(validateWizardStep(form({ type: 'cash' }), 'details'), {});
    assert.deepEqual(
      validateWizardStep(form({ type: 'savings' }), 'details'),
      {},
    );
    assert.deepEqual(
      validateWizardStep(
        form({
          type: 'credit',
          debt: '-5',
          creditLimit: '0',
          statementDay: '32',
          paymentDueDay: '10',
          interestRate: '250',
        }),
        'money',
      ),
      {
        debt: 'notNegative',
        creditLimit: 'positive',
        statementDay: 'day',
        interestRate: 'rate',
      },
    );
    assert.deepEqual(
      validateWizardStep(form({ type: 'debit', balance: 'x' }), 'money'),
      { balance: 'amount' },
    );
    assert.deepEqual(
      validateWizardStep(
        form({
          design: { mode: 'gradient', primary: '#123456', secondary: '#12' },
        }),
        'design',
      ),
      { secondary: 'hex' },
    );
    assert.equal(
      validateWizard(form({ type: 'debit', bankChoice: 'BBVA', balance: '-1' }))
        .firstInvalidStep,
      'money',
    );
  });

  it('derives a unique account name', () => {
    const credit = form({ type: 'credit', bankChoice: 'BBVA', last4: '1234' });
    assert.equal(deriveAccountName(credit, 'Crédito'), 'BBVA Crédito •1234');
    assert.equal(
      deriveAccountName(
        form({
          type: 'debit',
          bankChoice: OTHER_BANK,
          bankOther: ' Caja Morelia ',
        }),
        'Débito',
      ),
      'Caja Morelia Débito',
    );
    assert.equal(
      deriveAccountName(
        form({ type: 'cash', bankChoice: 'BBVA', last4: '1234' }),
        'Efectivo',
      ),
      'Efectivo',
    );
    assert.equal(uniqueAccountName('Efectivo', ['Nu Ahorro']), 'Efectivo');
    assert.equal(
      uniqueAccountName('Efectivo', ['efectivo', 'Efectivo (2)']),
      'Efectivo (3)',
    );
  });

  it('records a credit debt as a negative opening balance', () => {
    assert.equal(
      openingBalance(form({ type: 'credit', debt: '12,450' })),
      -12450,
    );
    assert.equal(
      Object.is(openingBalance(form({ type: 'credit', debt: '' })), 0),
      true,
    );
    assert.equal(
      openingBalance(form({ type: 'debit', balance: '5400.5' })),
      5400.5,
    );
  });

  it('builds the createAccount and credit terms payloads', () => {
    const credit = form({
      type: 'credit',
      bankChoice: 'Nu',
      nickname: ' Morada ',
      last4: '4321',
      currency: 'MXN',
      debt: '1,500',
      creditLimit: '30000',
      statementDay: '5',
      paymentDueDay: '25',
      design: { mode: 'solid', primary: '#9500ca', secondary: '#00696E' },
    });
    assert.deepEqual(buildCreateAccountInput(credit, 'Nu Crédito •4321'), {
      type: 'credit',
      name: 'Nu Crédito •4321',
      currency: 'MXN',
      initialBalance: -1500,
      metadata: {
        bank: 'Nu',
        last4: '4321',
        nickname: 'Morada',
        design: { primaryColor: '#9500CA' },
        creditLimit: 30000,
      },
    });
    assert.deepEqual(buildCreditTermsInput(credit), {
      statementDay: 5,
      paymentDueDay: 25,
    });
    assert.deepEqual(
      buildCreditTermsInput({ ...credit, interestRate: '45.5' }),
      { statementDay: 5, paymentDueDay: 25, interestRateAnnual: 45.5 },
    );
    assert.deepEqual(
      buildCreateAccountInput(
        form({ type: 'cash', currency: 'USD', balance: '200', last4: '1111' }),
        'Efectivo',
      ),
      {
        type: 'cash',
        name: 'Efectivo',
        currency: 'USD',
        initialBalance: 200,
        metadata: {},
      },
    );
  });

  it('creates the account with the next free name, then its terms', async () => {
    const calls: [string, Record<string, unknown> | undefined][] = [];
    let failures = 1;
    const run: GqlRunner = async <T>(
      query: string,
      variables?: Record<string, unknown>,
    ) => {
      calls.push([query, variables]);
      if (query === CREATE_ACCOUNT_MUTATION && failures-- > 0) {
        throw new Error(
          'Unique constraint failed on the fields: (`userId`,`name`)',
        );
      }
      const input = variables?.input as { name?: string } | undefined;
      return { createAccount: { id: 'new', name: input?.name } } as T;
    };
    const created = await createManualAccount(
      form({
        type: 'credit',
        bankChoice: 'BBVA',
        creditLimit: '1000',
        statementDay: '1',
        paymentDueDay: '20',
      }),
      { baseName: 'BBVA Crédito', existingNames: ['BBVA Crédito'], run },
    );
    assert.deepEqual(created, {
      id: 'new',
      name: 'BBVA Crédito (3)',
      termsSaved: true,
    });
    assert.deepEqual(
      calls.map(([q, v]) => [
        q,
        (v?.input as { name?: string })?.name ?? v?.accountId,
      ]),
      [
        [CREATE_ACCOUNT_MUTATION, 'BBVA Crédito (2)'],
        [CREATE_ACCOUNT_MUTATION, 'BBVA Crédito (3)'],
        [SET_CREDIT_CARD_TERMS_MUTATION, 'new'],
      ],
    );
  });

  it('keeps the account when only the terms fail', async () => {
    const run: GqlRunner = async <T>(query: string) => {
      if (query === SET_CREDIT_CARD_TERMS_MUTATION) throw new Error('boom');
      return { createAccount: { id: 'new', name: 'X' } } as T;
    };
    const created = await createManualAccount(
      form({
        type: 'credit',
        bankChoice: 'BBVA',
        creditLimit: '1000',
        statementDay: '1',
        paymentDueDay: '20',
      }),
      { baseName: 'X', existingNames: [], run },
    );
    assert.equal(created.termsSaved, false);
  });

  it('turns API errors into the user language', () => {
    assert.ok(
      isDuplicateNameError({
        message: 'Unique constraint failed on the fields: (`userId`,`name`)',
      }),
    );
    assert.ok(!isDuplicateNameError({ message: 'Account not found' }));
    assert.equal(
      accountErrorMessage(
        { message: 'The nickname must be 1 to 40 characters' },
        es.t,
      ),
      'El apodo puede tener hasta 40 caracteres.',
    );
    assert.equal(
      accountErrorMessage({ message: 'Account not found' }, en.t),
      "We couldn't find this account.",
    );
  });
});

describe('edit account', () => {
  const initial: AccountEditValues = {
    type: 'credit',
    linked: false,
    archived: false,
    nickname: 'Morada',
    design: { primaryColor: '#9500CA', secondaryColor: null },
    bank: 'Caja Morelia',
    last4: '4321',
    creditLimit: 30000,
    terms: { statementDay: 5, paymentDueDay: 25, interestRateAnnual: null },
  };
  const start = editFormOf(initial, bankChoiceOf(initial.bank));

  it('starts from the stored values', () => {
    assert.equal(start.bankChoice, OTHER_BANK);
    assert.equal(start.bankOther, 'Caja Morelia');
    assert.equal(start.design.mode, 'solid');
    assert.equal(start.hasTerms, true);
    assert.equal(bankChoiceOf('bbva').choice, 'BBVA');
    assert.equal(buildMetadataPatch(start, initial), null);
    assert.equal(buildTermsChange(start, initial), null);
  });

  it('sends only what changed; empty fields remove', () => {
    assert.deepEqual(
      buildMetadataPatch(
        {
          ...start,
          nickname: ' ',
          design: {
            mode: 'gradient',
            primary: '#9500CA',
            secondary: '#00696e',
          },
          last4: '',
        },
        initial,
      ),
      {
        nickname: null,
        design: { primaryColor: '#9500CA', secondaryColor: '#00696E' },
        last4: null,
      },
    );
    assert.deepEqual(
      buildMetadataPatch(
        { ...start, design: { ...start.design, mode: 'preset' } },
        initial,
      ),
      { design: null },
    );
  });

  it('never changes bank fields of a linked account', () => {
    const linked = { ...initial, linked: true };
    assert.deepEqual(
      buildMetadataPatch(
        { ...start, bankChoice: 'BBVA', last4: '9999' },
        linked,
      ),
      null,
    );
    assert.deepEqual(validateEdit({ ...start, last4: 'abc' }, linked), {});
    assert.deepEqual(validateEdit({ ...start, last4: 'abc' }, initial), {
      last4: 'last4',
    });
  });

  it("edits a linked card's limit", () => {
    const linked = { ...initial, linked: true };
    assert.deepEqual(
      buildMetadataPatch({ ...start, creditLimit: '45000' }, linked),
      { creditLimit: 45000 },
    );
    assert.deepEqual(validateEdit({ ...start, creditLimit: '0' }, linked), {
      creditLimit: 'positive',
    });
  });

  it('sets, updates or removes the credit terms', () => {
    assert.deepEqual(
      buildTermsChange({ ...start, interestRate: '39.9' }, initial),
      {
        kind: 'set',
        input: { statementDay: 5, paymentDueDay: 25, interestRateAnnual: 39.9 },
      },
    );
    assert.deepEqual(buildTermsChange({ ...start, hasTerms: false }, initial), {
      kind: 'remove',
    });
    assert.equal(
      buildTermsChange(start, { ...initial, type: 'debit', terms: null }),
      null,
    );
  });

  it('saves metadata, then terms', async () => {
    const calls: string[] = [];
    const run: GqlRunner = async <T>(query: string) => {
      calls.push(query);
      return {} as T;
    };
    await saveAccountChanges(
      'a',
      { metadata: { nickname: 'X' }, terms: { kind: 'remove' } },
      run,
    );
    assert.deepEqual(calls, [
      UPDATE_ACCOUNT_MUTATION,
      REMOVE_CREDIT_CARD_TERMS_MUTATION,
    ]);
    assert.equal(
      designInputOf({
        mode: 'preset',
        primary: '#000000',
        secondary: '#000000',
      }),
      null,
    );
  });
});
