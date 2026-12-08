import { strict as assert } from 'node:assert';
import { describe, it } from 'node:test';

import { testLocalizer } from '@finnit/core/i18n/testing';
import { GraphqlRequestError } from '@finnit/core/graphql/request';
import { transactionErrorMessage } from './api';
import { linkErrorKey, linkErrorMessage } from './link-errors';
import { cancellationNote } from './cancellation';
import {
  buildUpdateInput,
  detailFormOf,
  validateDetailForm,
} from '@finnit/core/transaction-detail/form';
import type { TransactionDetail } from '@finnit/core/transaction-detail/types';
import {
  ownNameUpdate,
  shownSuggestion,
} from '@finnit/core/transaction-detail/edit';
import {
  deleteBlock,
  editRules,
  formatFileSize,
  sourceKind,
  toAttachmentView,
  toTransactionDetailView,
  canCancelMovement,
} from '@finnit/core/transaction-detail/view';

const tx = (over: Partial<TransactionDetail> = {}): TransactionDetail => ({
  id: 't-1',
  type: 'expense',
  amount: 80,
  currency: 'MXN',
  txnDate: '2026-10-12T00:00:00.000Z',
  description: 'Cena',
  merchantName: 'La Fonda',
  isPending: false,
  source: 'manual',
  transferDirection: null,
  accountId: 'acc-1',
  account: {
    id: 'acc-1',
    name: 'BBVA Débito',
    type: 'debit',
    metadata: { nickname: 'Nómina' },
  },
  category: { id: 'cat-food', name: 'Comida', parentId: null },
  displayName: 'La Fonda',
  isPrivate: false,
  aliasId: null,
  hasOwnAlias: false,
  originalDescription: 'La Fonda',
  notes: null,
  categorySource: 'manual',
  attachments: [],
  transferCounterpart: null,
  recurringPayment: null,
  ...over,
});

const es = testLocalizer('es');
const today = '2026-10-13';

describe('transaction detail: what can change', () => {
  it('manual income/expense: everything', () => {
    assert.deepEqual(editRules(tx()), {
      account: true,
      amount: true,
      date: true,
      merchant: true,
      description: true,
      category: true,
      notes: true,
    });
    assert.equal(deleteBlock(tx()), null);
  });

  it('bank and statement movements: only the category and notes', () => {
    for (const source of ['imported', 'statement']) {
      assert.deepEqual(editRules(tx({ source })), {
        account: false,
        amount: false,
        date: false,
        merchant: false,
        description: false,
        category: true,
        notes: true,
      });
      // They can be deleted too (never imported again).
      assert.equal(deleteBlock(tx({ source })), null);
    }
    // A bank adjustment still takes notes (and its name).
    const adjustment = editRules(
      tx({ source: 'imported', type: 'adjustment' }),
    );
    assert.equal(adjustment.category, false);
    assert.equal(adjustment.notes, true);
  });

  it('transfers keep amount, date and category; adjustments keep the amount', () => {
    const transfer = editRules(tx({ type: 'transfer' }));
    assert.equal(transfer.account, false);
    assert.equal(transfer.amount, false);
    assert.equal(transfer.date, false);
    assert.equal(transfer.category, false);
    assert.equal(transfer.description, true);
    // A transfer is deleted whole.
    assert.equal(deleteBlock(tx({ type: 'transfer' })), null);
    assert.equal(editRules(tx({ type: 'adjustment' })).amount, false);
    assert.equal(editRules(tx({ type: 'adjustment' })).account, false);
    // An expense that is a converted transfer's side keeps its account too.
    assert.equal(editRules(tx({ transferId: 'tr-1' })).account, false);
  });

  it('names where it came from', () => {
    assert.equal(sourceKind('manual'), 'manual');
    assert.equal(sourceKind('imported'), 'bank');
    assert.equal(sourceKind('statement'), 'statement');
    assert.equal(sourceKind('ocr'), 'receipt');
  });
});

describe('transaction detail: the edit form', () => {
  const rules = editRules(tx());

  it('starts from the saved values', () => {
    assert.deepEqual(detailFormOf(tx()), {
      accountId: 'acc-1',
      amount: '80.00',
      date: '2026-10-12',
      categoryId: 'cat-food',
      merchantName: 'La Fonda',
      description: 'Cena',
      notes: '',
    });
    assert.equal(detailFormOf(tx({ notes: 'Con Ana' })).notes, 'Con Ana');
  });

  it('sends only what changed and the rules allow', () => {
    const initial = detailFormOf(tx());
    assert.equal(buildUpdateInput(initial, initial, rules), null);
    assert.deepEqual(
      buildUpdateInput(
        { ...initial, amount: '1,250.5', merchantName: ' Oxxo ' },
        initial,
        rules,
      ),
      { amount: 1250.5, merchantName: 'Oxxo' },
    );
    const importedRules = editRules(tx({ source: 'imported' }));
    assert.deepEqual(
      buildUpdateInput(
        { ...initial, amount: '5', categoryId: 'cat-2', description: 'x' },
        initial,
        importedRules,
      ),
      { categoryId: 'cat-2' },
    );
    // Notes go on any movement; emptied ones are sent as "" (cleared).
    assert.deepEqual(
      buildUpdateInput(
        { ...initial, notes: '  Con Ana ' },
        initial,
        importedRules,
      ),
      { notes: 'Con Ana' },
    );
    assert.deepEqual(
      buildUpdateInput(
        { ...initial, notes: ' ' },
        { ...initial, notes: 'Con Ana' },
        rules,
      ),
      { notes: '' },
    );
    // Another account moves it; a bank movement can't move.
    assert.deepEqual(
      buildUpdateInput({ ...initial, accountId: 'acc-2' }, initial, rules),
      { accountId: 'acc-2' },
    );
    assert.equal(
      buildUpdateInput(
        { ...initial, accountId: 'acc-2' },
        initial,
        importedRules,
      ),
      null,
    );
    // An emptied category isn't sent (the API can't clear it).
    assert.equal(
      buildUpdateInput({ ...initial, categoryId: '' }, initial, rules),
      null,
    );
  });

  it('validates amount and date only when editable', () => {
    const form = { ...detailFormOf(tx()), amount: '0', date: '2026-10-20' };
    assert.deepEqual(validateDetailForm(form, rules, today), {
      amount: 'amountInvalid',
      date: 'dateInFuture',
    });
    assert.deepEqual(
      validateDetailForm(form, editRules(tx({ source: 'imported' })), today),
      {},
    );
    assert.equal(
      validateDetailForm({ ...form, amount: '' }, rules, today).amount,
      'amountRequired',
    );
  });
});

describe('transaction detail: view', () => {
  it('shows a signed amount, the account nickname and the category', () => {
    const view = toTransactionDetailView(tx(), today, es);
    assert.equal(view.title, 'La Fonda');
    assert.equal(view.amount, '-$80.00');
    assert.equal(view.variant, 'expense');
    assert.equal(view.accountLabel, 'Nómina');
    assert.equal(view.categoryLabel, 'Comida');
    assert.equal(view.dateLabel, '12 de octubre de 2026');
    assert.equal(view.original, null);
    assert.equal(view.typeLabel, 'Gasto');
  });

  it('keeps the original of a private movement for "Ver original"', () => {
    const view = toTransactionDetailView(
      tx({
        isPrivate: true,
        hasOwnAlias: true,
        displayName: 'Regalo',
        originalDescription: 'LIVERPOOL INSURGENTES',
      }),
      today,
      es,
    );
    assert.equal(view.title, 'Regalo');
    assert.equal(view.isPrivate, true);
    assert.equal(view.original, 'LIVERPOOL INSURGENTES');
  });

  it('links the transfer side and the recurring payment', () => {
    const view = toTransactionDetailView(
      tx({
        type: 'transfer',
        transferDirection: 'out',
        category: null,
        transferCounterpart: {
          transferId: 'tr-1',
          converted: true,
          transactionId: 't-2',
          accountId: 'acc-2',
          accountName: 'Mi tarjeta',
          direction: 'out',
        },
        recurringPayment: {
          occurrenceId: 'occ-1',
          recurringExpenseId: 'rec-1',
          name: 'Netflix',
          dueDate: '2026-10-05T00:00:00.000Z',
        },
      }),
      today,
      es,
    );
    assert.deepEqual(view.counterpart, {
      transferId: 'tr-1',
      converted: true,
      transactionId: 't-2',
      label: 'Hacia Mi tarjeta',
      route: 'Nómina → Mi tarjeta',
      from: 'Nómina',
      to: 'Mi tarjeta',
      side: 'out',
    });
    assert.equal(view.convertSource, null);
    assert.deepEqual(toTransactionDetailView(tx(), today, es).convertSource, {
      id: 't-1',
      type: 'expense',
      balanceEffect: null,
      accountId: 'acc-1',
      currency: 'MXN',
      amount: 80,
      txnDate: '2026-10-12T00:00:00.000Z',
    });
    // The bank's card payment converts (and pays the card); a manual
    // adjustment or "Diferencia con el banco" doesn't.
    const payment = tx({
      type: 'adjustment',
      source: 'imported',
      balanceEffect: 1300,
      amount: 1300,
      category: null,
      bankDifference: false,
      account: { id: 'acc-1', name: 'Explora', type: 'credit' },
    });
    const paymentView = toTransactionDetailView(payment, today, es, ['acc-1']);
    assert.equal(paymentView.convertSource?.balanceEffect, 1300);
    assert.equal(paymentView.canRecordCardPayment, true);
    assert.equal(
      toTransactionDetailView({ ...payment, source: 'manual' }, today, es)
        .convertSource,
      null,
    );
    assert.equal(
      toTransactionDetailView({ ...payment, bankDifference: true }, today, es)
        .convertSource,
      null,
    );
    assert.deepEqual(view.recurring, {
      href: '/payments?date=2026-10-05',
      label: 'Netflix · vencía el 5 de octubre',
      occurrenceId: 'occ-1',
    });
    // Already pays it: nothing else to link.
    assert.equal(view.canLinkRecurring, false);
    assert.equal(view.categoryLabel, null);
    assert.equal(view.amount, '-$80.00');
  });

  it('downloads attachments through the file proxy', () => {
    assert.deepEqual(
      toAttachmentView(
        {
          id: 'a-1',
          fileName: 'ticket.jpg',
          fileType: 'image/jpeg',
          fileSize: 1_258_291,
          downloadPath: '/attachments/a-1/file',
          uploadedAt: '2026-10-12T10:00:00Z',
        },
        'Archivo',
      ),
      {
        id: 'a-1',
        name: 'ticket.jpg',
        meta: 'JPG · 1.2 MB',
        href: '/api/files/attachments/a-1/file',
      },
    );
    assert.equal(
      toAttachmentView(
        {
          id: 'a-2',
          fileName: null,
          fileType: 'application/pdf',
          fileSize: null,
          downloadPath: null,
          uploadedAt: '2026-10-12T10:00:00Z',
        },
        'Archivo',
      ).href,
      null,
    );
    assert.equal(formatFileSize(820 * 1024), '820 KB');
    assert.equal(formatFileSize(12), '12 B');
  });

  it('turns API refusals into friendly messages', () => {
    const msg = (message: string) =>
      transactionErrorMessage(
        new GraphqlRequestError(message, 'VALIDATION_ERROR', true),
        es.t,
      );
    assert.match(
      msg('Cannot delete transaction that is a debt payment'),
      /Deudas/,
    );
    assert.match(
      msg('Cannot delete transaction that is part of a transfer'),
      /transferencias/i,
    );
    assert.match(msg('Transaction not found'), /ya no existe/);
  });
});

describe('transaction detail: the editor', () => {
  const options = [
    { value: 'cat-food', label: 'Comida', group: 'Comida', keywords: [] },
    { value: 'cat-fun', label: 'Diversión', group: 'Diversión', keywords: [] },
  ];

  it('suggests a category only when it differs and the picker has it', () => {
    const similar = {
      categoryId: 'cat-fun',
      source: 'history' as const,
      count: 4,
    };
    assert.deepEqual(shownSuggestion(similar, 'cat-food', options), {
      ...similar,
      label: 'Diversión',
    });
    assert.equal(shownSuggestion(similar, 'cat-fun', options), null);
    assert.equal(
      shownSuggestion({ ...similar, categoryId: 'hidden' }, '', options),
      null,
    );
    assert.equal(shownSuggestion(null, '', options), null);
  });

  it('drops the own name once an automatic name is created', () => {
    const input = { displayName: 'Cena', isPrivate: true };
    assert.deepEqual(
      ownNameUpdate({
        ruleCreated: true,
        hasOwnAlias: true,
        changed: false,
        input,
      }),
      { displayName: null, isPrivate: true },
    );
    assert.equal(
      ownNameUpdate({
        ruleCreated: true,
        hasOwnAlias: false,
        changed: false,
        input,
      }),
      null,
    );
    assert.deepEqual(
      ownNameUpdate({
        ruleCreated: false,
        hasOwnAlias: false,
        changed: true,
        input,
      }),
      input,
    );
    assert.equal(
      ownNameUpdate({
        ruleCreated: false,
        hasOwnAlias: true,
        changed: false,
        input,
      }),
      null,
    );
  });
});

describe('transaction detail: loan payments', () => {
  it('an expense that pays nothing can be linked to a loan', () => {
    const view = toTransactionDetailView(tx(), today, es);
    assert.equal(view.canLinkLoan, true);
    assert.equal(view.canLinkRecurring, true);
    assert.equal(view.loan, null);
    assert.equal(
      toTransactionDetailView(tx({ type: 'income' }), today, es).canLinkLoan,
      false,
    );
    assert.equal(
      toTransactionDetailView(tx({ isPending: true }), today, es).canLinkLoan,
      false,
    );
  });

  it('a loan payment links to the loan and hides the recurring link', () => {
    const view = toTransactionDetailView(
      tx({
        recurringPayment: {
          occurrenceId: 'occ-1',
          recurringExpenseId: 'rec-1',
          name: 'Préstamo DiDi',
          dueDate: '2026-10-03T00:00:00.000Z',
        },
        loanPayment: {
          debtId: 'debt-1',
          debtName: 'Préstamo DiDi',
          occurrenceId: 'occ-1',
          dueDate: '2026-10-03T00:00:00.000Z',
        },
      }),
      today,
      es,
    );
    assert.equal(view.recurring, null);
    assert.equal(view.canLinkLoan, false);
    assert.deepEqual(view.loan, {
      href: '/planning/debts/debt-1',
      label: 'Pago de Préstamo DiDi del 3 de octubre',
      occurrenceId: 'occ-1',
    });
    // Older answers without loanPayments: one row per loan.
    assert.equal(view.loanPayments?.loans.length, 1);
  });

  it('lists what one movement paid on each loan of the lender', () => {
    const view = toTransactionDetailView(
      tx({
        amount: 1458.33,
        loanPayment: {
          debtId: 'a',
          debtName: 'Préstamo de Oscar',
          occurrenceId: null,
          dueDate: null,
        },
        loanPayments: [
          {
            debtId: 'a',
            debtName: 'Préstamo de Oscar',
            lenderName: 'Oscar',
            amount: 1000,
            occurrenceId: null,
            dueDate: null,
            items: [
              {
                id: 'first#1',
                kind: 'installment',
                description: null,
                number: 1,
                of: 1,
                dueDate: null,
                amount: 1000,
              },
            ],
          },
          {
            debtId: 'b',
            debtName: 'Tarjeta de Oscar',
            lenderName: 'Oscar',
            amount: 458.33,
            occurrenceId: null,
            dueDate: null,
            items: [
              {
                id: 'lav#2',
                kind: 'installment',
                description: 'Lavadora',
                number: 2,
                of: 6,
                dueDate: '2026-06-02T00:00:00.000Z',
                amount: 458.33,
              },
            ],
          },
          {
            debtId: 'c',
            debtName: 'Préstamo viejo',
            lenderName: 'Oscar',
            amount: 50,
            occurrenceId: null,
            dueDate: null,
            items: [],
          },
        ],
      }),
      today,
      es,
    );
    const paid = view.loanPayments!;
    assert.equal(paid.title, 'Pago a Oscar');
    assert.deepEqual(
      paid.rows.map((r) => [r.label, r.dateLabel, r.href]),
      [
        [
          'Préstamo de Oscar · $1,000.00',
          'Sin fecha límite',
          '/planning/debts/a',
        ],
        ['Lavadora 02/06 · $458.33', '2 jun', '/planning/debts/b'],
        ['Abono al saldo · $50.00', null, '/planning/debts/c'],
      ],
    );
    assert.equal(paid.loans[1]!.amountLabel, '$458.33');
  });
});

describe('cancelling a card movement', () => {
  it('applies to expenses and income on a credit card not cancelled yet', () => {
    const card = { type: 'credit' };
    assert.equal(
      canCancelMovement({ type: 'expense', cancelledAt: null, account: card }),
      true,
    );
    assert.equal(
      canCancelMovement({
        type: 'expense',
        cancelledAt: null,
        account: { type: 'debit' },
      }),
      false,
    );
    assert.equal(
      canCancelMovement({
        type: 'expense',
        cancelledAt: '2026-10-01T00:00:00.000Z',
        account: card,
      }),
      false,
    );
    assert.equal(
      canCancelMovement({ type: 'transfer', cancelledAt: null, account: card }),
      false,
    );
  });

  it("says what the movement's statement shows", () => {
    const l = testLocalizer();
    assert.equal(cancellationNote(null, l), l.t('transaction.cancel.verify'));
    const on = {
      statementDate: '2026-10-28',
      appears: true,
      reversalFound: false,
    };
    assert.match(cancellationNote(on, l), /28 oct/);
    assert.equal(
      cancellationNote(on, l),
      l.t('transaction.cancel.appears', { date: '28 oct' }),
    );
    assert.equal(
      cancellationNote({ ...on, reversalFound: true }, l),
      l.t('transaction.cancel.appearsWithReversal', { date: '28 oct' }),
    );
    assert.equal(
      cancellationNote({ ...on, appears: false }, l),
      l.t('transaction.cancel.notOnStatement', { date: '28 oct' }),
    );
  });
});

describe('transaction detail: paso a meses', () => {
  const credit = tx({
    type: 'adjustment',
    source: 'imported',
    balanceEffect: 5098,
    amount: 5098,
    category: null,
    bankDifference: false,
    account: { id: 'acc-1', name: 'Explora', type: 'credit' },
  });

  it('offers linking a card credit as a purchase moving to installments', () => {
    const view = toTransactionDetailView(credit, today, es, ['acc-1']);
    assert.equal(view.canLinkInstallmentsReversal, true);
    assert.equal(view.installmentsReversal, null);
    assert.equal(view.canRecordCardPayment, true);
    // Not an expense, a debit account's credit or the bank difference.
    assert.equal(
      toTransactionDetailView(tx(), today, es).canLinkInstallmentsReversal,
      false,
    );
    assert.equal(
      toTransactionDetailView(
        { ...credit, account: { id: 'acc-1', name: 'Nu', type: 'debit' } },
        today,
        es,
      ).canLinkInstallmentsReversal,
      false,
    );
    assert.equal(
      toTransactionDetailView({ ...credit, bankDifference: true }, today, es)
        .canLinkInstallmentsReversal,
      false,
    );
  });

  it('a linked reversal is no transfer or card payment', () => {
    const view = toTransactionDetailView(
      {
        ...credit,
        installmentsReversalOf: { debtId: 'd-1', debtName: 'Regalo mamá' },
      },
      today,
      es,
      ['acc-1'],
    );
    assert.deepEqual(view.installmentsReversal, {
      debtId: 'd-1',
      href: '/planning/debts/d-1',
      label:
        'Es el paso a meses de Regalo mamá: no cuenta como pago a la tarjeta.',
    });
    assert.equal(view.canLinkInstallmentsReversal, false);
    assert.equal(view.convertSource, null);
    assert.equal(view.canRecordCardPayment, false);
    assert.equal(view.mergeable, false);
  });

  it('says a purchase moved to installments', () => {
    const view = toTransactionDetailView(
      tx({ movedToInstallmentsOf: { debtId: 'd-1', debtName: 'Regalo mamá' } }),
      today,
      es,
    );
    assert.equal(
      view.movedToInstallments?.label,
      'Pasó a meses en Regalo mamá: cuentan sus mensualidades, no esta compra.',
    );
  });
});

describe('transaction detail: what it pays already', () => {
  const noLinks = (view: ReturnType<typeof toTransactionDetailView>) => [
    view.canLinkRecurring,
    view.canLinkLoan,
    view.canLinkCardInstallment,
  ];
  const card = {
    id: 'card',
    name: 'Explora',
    type: 'credit' as const,
    metadata: null,
  };

  it('offers no "Ligar…" once the list says it pays something', () => {
    const view = toTransactionDetailView(
      tx({ account: card, paymentLink: 'recurring' }),
      today,
      es,
    );
    assert.deepEqual(noLinks(view), [false, false, false]);
  });

  it('a whole card purchase in installments unlinks instead of linking', () => {
    const view = toTransactionDetailView(
      tx({
        account: card,
        installmentsPurchaseOf: { debtId: 'plan', debtName: 'Tele' },
      }),
      today,
      es,
    );
    assert.deepEqual(noLinks(view), [false, false, false]);
    assert.deepEqual(view.installmentsPurchase, {
      debtId: 'plan',
      href: '/planning/debts/plan',
      name: 'Tele',
    });
  });

  it('unlinks each loan it pays on a scheduled payment', () => {
    const payment = (debtId: string, occurrenceId: string | null) => ({
      debtId,
      debtName: `Préstamo ${debtId}`,
      lenderName: 'Oscar',
      amount: 500,
      items: [],
      occurrenceId,
      dueDate: occurrenceId ? '2026-10-03T00:00:00.000Z' : null,
    });
    const view = toTransactionDetailView(
      tx({
        loanPayments: [
          payment('a', 'occ-a'),
          payment('b', 'occ-b'),
          payment('c', null),
        ],
      }),
      today,
      es,
    );
    assert.deepEqual(view.loanUnlinks, [
      { occurrenceId: 'occ-a', debtId: 'a', name: 'Préstamo a' },
      { occurrenceId: 'occ-b', debtId: 'b', name: 'Préstamo b' },
    ]);
    assert.equal(view.canLinkLoan, false);
  });
});

describe('link errors', () => {
  const conflict = (
    reason?: string,
    message = 'This movement already pays something else',
  ) => new GraphqlRequestError(message, 'CONFLICT', true, reason);

  it('maps the API reason (or its older English message) to our text', () => {
    assert.equal(
      linkErrorKey(conflict('paymentAlreadyLinked', 'x')),
      'transaction.linkErrors.paymentAlreadyLinked',
    );
    assert.equal(
      linkErrorKey(
        conflict(
          undefined,
          'This transaction already pays another recurring expense',
        ),
      ),
      'transaction.linkErrors.movementAlreadyLinked',
    );
    assert.equal(linkErrorKey(new Error('boom')), null);
    assert.equal(
      transactionErrorMessage(conflict('movementAlreadyLinked'), es.t),
      'Este movimiento ya está ligado a otro pago. Deslígalo primero.',
    );
  });

  it('never shows the API’s raw message', () => {
    const raw = new GraphqlRequestError('Something odd', 'CONFLICT', true);
    assert.equal(
      linkErrorMessage(raw, es.t, transactionErrorMessage),
      'No se pudo completar. Inténtalo de nuevo.',
    );
    const offline = new GraphqlRequestError('offline', 'NETWORK_ERROR');
    assert.equal(
      linkErrorMessage(offline, es.t, transactionErrorMessage),
      transactionErrorMessage(offline, es.t),
    );
  });
});
