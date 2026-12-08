import { strict as assert } from 'node:assert';
import { describe, it } from 'node:test';

import { testLocalizer } from '../i18n/testing';
import type {
  ScreenshotImport,
  ScreenshotLine,
  ScreenshotLinePayment,
} from './graphql';
import {
  linePayableOptions,
  screenshotPayableVariables,
  unlinkedPayments,
  withLinePayment,
} from './payments';
import {
  buildScreenshotReview,
  maskScreenshotReview,
  checkFieldsOf,
  lineChangeOf,
  lineDraftOf,
  validateLineDraft,
} from './view';

const es = testLocalizer('es');
const line = (patch: Partial<ScreenshotLine> = {}): ScreenshotLine => ({
  id: 'l1',
  date: '2026-11-02T00:00:00.000Z',
  merchant: 'Netflix',
  amount: 299,
  direction: 'out',
  inProcess: true,
  review: [],
  status: 'pending',
  categoryId: null,
  matchedTransaction: null,
  notes: null,
  pays: null,
  payFailed: null,
  ...patch,
});
const netflixDec: ScreenshotLinePayment = {
  occurrenceId: 'occ-dec',
  expenseId: 'rec-netflix',
  debtId: null,
  name: 'Netflix',
  dueDate: '2026-12-09T00:00:00.000Z',
  amount: 299,
  currency: 'MXN',
  suggested: true,
};
const shot = (lines: ScreenshotLine[]): ScreenshotImport => ({
  id: 's1',
  status: 'needs_review',
  accountHint: 'Clásica Banamex **482',
  last4: '482',
  account: { id: 'a1', name: 'Clásica', currency: 'MXN' },
  lines,
  movementsRead: lines.length,
  errorMessage: null,
});

describe('checkFieldsOf', () => {
  it('lists what to check in the row order: name, amount, date', () => {
    const [unsure, unread, fine] = buildScreenshotReview(
      shot([
        line({ review: ['date', 'merchant'] }),
        line({ id: 'l2', amount: 0 }),
        line({ id: 'l3' }),
      ]),
      es,
    ).rows;
    assert.deepEqual(checkFieldsOf(unsure!), ['merchant', 'date']);
    assert.deepEqual(checkFieldsOf(unread!), ['amount']);
    assert.deepEqual(checkFieldsOf(fine!), []);
  });
});

describe('screenshot review', () => {
  it('counts what will be saved, what is registered and what to check', () => {
    const review = buildScreenshotReview(
      shot([
        line(),
        line({ id: 'l2', amount: 2500, direction: 'in', inProcess: false }),
        line({
          id: 'l3',
          status: 'matched',
          matchedTransaction: {
            id: 't',
            date: '2026-11-02T00:00:00.000Z',
            amount: 499,
            name: 'Smartfit',
          },
        }),
        line({ id: 'l4', merchant: 'Dïdi', review: ['date'] }),
        line({ id: 'l5', status: 'ignored' }),
      ]),
      es,
    );
    assert.equal(review.toSave, 3);
    assert.equal(review.alreadyRegistered, 1);
    assert.equal(review.toCheck, 1);
    assert.equal(review.blocked, false);
    assert.match(review.total, /^\+\$1,902\.00/);
    const [netflix, refund, gym, didi] = review.rows;
    assert.match(netflix!.amount, /^-\$299\.00/);
    assert.equal(netflix!.date, '2 nov');
    assert.equal(netflix!.inProcess, true);
    assert.match(refund!.amount, /^\+\$2,500\.00/);
    assert.equal(gym!.included, false);
    assert.equal(gym!.registered?.name, 'Smartfit');
    assert.equal(didi!.checkDate, true);
  });

  it('a line without amount blocks saving until it is fixed or left out', () => {
    assert.equal(
      buildScreenshotReview(shot([line({ amount: 0 })]), es).blocked,
      true,
    );
    assert.equal(
      buildScreenshotReview(shot([line({ amount: 0, status: 'ignored' })]), es)
        .blocked,
      false,
    );
  });

  it('sends only what changed, or the checked fields of a flagged line', () => {
    const base = line({ review: ['date'] });
    const draft = lineDraftOf(base);
    assert.deepEqual(validateLineDraft(draft, '2026-11-03'), {});
    assert.deepEqual(lineChangeOf(base, draft), {
      date: '2026-11-02T00:00:00.000Z',
    });
    assert.equal(lineChangeOf(line(), lineDraftOf(line())), null);
    assert.deepEqual(
      lineChangeOf(line(), {
        ...lineDraftOf(line()),
        merchant: ' Netflix Premium ',
        amount: '310',
        inProcess: false,
      }),
      { merchant: 'Netflix Premium', amount: 310, inProcess: false },
    );
    assert.deepEqual(
      validateLineDraft(
        { ...draft, amount: '', merchant: ' ', date: '2026-12-01' },
        '2026-11-03',
      ),
      {
        amount: 'amountRequired',
        merchant: 'merchantRequired',
        date: 'dateInvalid',
      },
    );
  });
});

describe('screenshot payments', () => {
  const option = (occurrenceId: string, categoryId: string | null = null) => ({
    occurrenceId,
    debtId: null,
    expenseId: 'rec',
    name: 'Netflix',
    day: '2026-11-09',
    label: 'Netflix · 9 nov',
    dateLabel: '',
    amount: 299,
    currency: 'MXN',
    amountLabel: '$299.00',
    accountId: null,
    categoryId,
    paidWithoutExpense: false,
    merchantPattern: null,
    isVariableAmount: false,
    originalCurrency: null,
  });

  it('shows the payment a pending expense pays, masked with the amounts', () => {
    const review = buildScreenshotReview(
      shot([
        line({ pays: netflixDec }),
        line({ id: 'l2', status: 'ignored', pays: netflixDec }),
      ]),
      es,
    );
    const [paid, ignored] = review.rows;
    assert.equal(paid!.payment?.label, 'Netflix · 9 dic');
    assert.equal(paid!.payment?.suggested, true);
    assert.equal(paid!.payment?.loan, false);
    assert.match(paid!.payment!.amount, /^\$299\.00/);
    assert.equal(ignored!.payment, null);
    const masked = maskScreenshotReview(review).rows[0]!.payment!;
    assert.doesNotMatch(masked.amount, /299/);
    assert.equal(masked.label, 'Netflix · 9 dic');
  });

  it('sends notes and the payment only when they change; money in pays nothing', () => {
    const base = line({ pays: netflixDec });
    const draft = lineDraftOf(base);
    assert.equal(draft.pays, 'occ-dec');
    assert.equal(lineChangeOf(base, draft), null);
    assert.deepEqual(
      lineChangeOf(base, { ...draft, notes: ' plan familiar ', pays: null }),
      { notes: 'plan familiar', pays: null },
    );
    assert.deepEqual(lineChangeOf(base, { ...draft, direction: 'in' }), {
      direction: 'in',
      pays: null,
    });
    assert.deepEqual(
      lineChangeOf(line({ notes: 'x' }), {
        ...lineDraftOf(line({ notes: 'x' })),
        notes: '',
      }),
      { notes: null },
    );
  });

  it("offers only the payments no other line pays, plus the line's own", () => {
    const own = line({ pays: netflixDec });
    const data = shot([
      own,
      line({ id: 'l2', pays: { ...netflixDec, occurrenceId: 'occ-nov' } }),
      line({
        id: 'l3',
        status: 'ignored',
        pays: { ...netflixDec, occurrenceId: 'occ-oct' },
      }),
    ]);
    const ids = linePayableOptions(
      data,
      own,
      [option('occ-nov'), option('occ-oct')],
      '2026-11-03',
      es,
    ).map((o) => o.occurrenceId);
    assert.deepEqual(ids, ['occ-dec', 'occ-oct']);
  });

  it('picking a payment fills an empty category', () => {
    const draft = lineDraftOf(line());
    assert.equal(
      withLinePayment(draft, option('occ', 'subs')).categoryId,
      'subs',
    );
    assert.equal(
      withLinePayment({ ...draft, categoryId: 'mine' }, option('occ', 'subs'))
        .categoryId,
      'mine',
    );
    assert.equal(withLinePayment(draft, null).pays, null);
  });

  it('lists what saving could not link, and reaches the oldest movement', () => {
    const data = shot([
      line({ pays: netflixDec, payFailed: 'needsReceiver' }),
      line({ id: 'l2', date: '2026-08-01T00:00:00.000Z' }),
    ]);
    assert.deepEqual(unlinkedPayments(data), [
      { merchant: 'Netflix', payment: 'Netflix', reason: 'needsReceiver' },
    ]);
    assert.equal(
      screenshotPayableVariables(data, '2026-11-03').from,
      '2026-08-01T00:00:00.000Z',
    );
  });
});
