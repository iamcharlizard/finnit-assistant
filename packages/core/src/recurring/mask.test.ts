import { strict as assert } from 'node:assert';
import { describe, it } from 'node:test';

import { MASKED_AMOUNT } from '../finance/mask';
import { maskCalendarSummary, type CalendarSummary } from '../calendar/summary';
import { maskRecurringAnalytics, type RecurringAnalytics } from './analytics';
import { maskRecurringDetail, type RecurringDetailView } from './detail';
import { maskSuggestionCard, type SuggestionCard } from './suggestions';
import type { ApiRecurringExpense } from './types';
import {
  maskRecurringView,
  type ExpenseItem,
  type PaymentItem,
  type RecurringScreenView,
} from './view';

const m = MASKED_AMOUNT;

const payment = {
  key: 'p1',
  name: 'Préstamo',
  amount: 1000,
  amountLabel: '≈ $1,000.00',
  dateLabel: 'Mañana · 9 dic',
  accountLabel: 'Nómina',
  paidLabel: 'Pagado $300.00 de $1,000.00',
  progress: 0.3,
  match: {
    id: 's',
    version: 1,
    transactionId: 't',
    label: 'SPOTIFY · 9 dic · US$7.99',
    reason: 'currency',
  },
} as unknown as PaymentItem;

const expense = {
  id: 'e1',
  name: 'Netflix',
  amountLabel: '$219.00',
  monthlyLabel: '≈ $219.00 al mes',
  monthlyCost: 219,
  nextDueLabel: 'Próximo: Mañana · 9 dic',
  expense: { id: 'e1', amount: 219 } as ApiRecurringExpense,
} as unknown as ExpenseItem;

describe('maskRecurringView', () => {
  const view = {
    periodLabel: 'diciembre 2026',
    events: [{ id: 'p1', title: 'Préstamo', amountLabel: '$1,000.00' }],
    payments: [payment],
    totals: {
      toPay: '$1,000.00',
      toPayCount: 1,
      paid: '$0.00',
      paidCount: 0,
      fixedMonthly: '$219.00',
      activeCount: 1,
    },
    expenses: [expense],
  } as unknown as RecurringScreenView;
  const masked = maskRecurringView(view);

  it('masks the calendar, the payments and the totals', () => {
    assert.equal(masked.events[0]!.amountLabel, m);
    const [p] = masked.payments;
    assert.equal(p!.amountLabel, `≈ ${m}`);
    assert.equal(p!.paidLabel, `Pagado ${m} de ${m}`);
    assert.equal(p!.match!.label, `SPOTIFY · 9 dic · ${m}`);
    assert.deepEqual(masked.totals, {
      ...view.totals,
      toPay: m,
      paid: m,
      fixedMonthly: m,
    });
  });

  it('keeps names, dates, numbers and the progress bar', () => {
    const [p] = masked.payments;
    assert.equal(p!.name, 'Préstamo');
    assert.equal(p!.dateLabel, 'Mañana · 9 dic');
    assert.equal(p!.amount, 1000);
    assert.equal(p!.progress, 0.3);
    assert.equal(masked.periodLabel, 'diciembre 2026');
  });

  it('masks the expenses but not the row their forms read', () => {
    const [e] = masked.expenses;
    assert.equal(e!.amountLabel, m);
    assert.equal(e!.monthlyLabel, `≈ ${m} al mes`);
    assert.equal(e!.nextDueLabel, 'Próximo: Mañana · 9 dic');
    assert.equal(e!.expense, expense.expense);
  });
});

describe('maskSuggestionCard', () => {
  it('masks its amount and its movements', () => {
    const card = {
      name: 'Spotify',
      amountLabel: '$129.00',
      nextDueLabel: '9 dic',
      evidence: [{ key: 'a', dateLabel: '9 nov', amountLabel: '$129.00' }],
    } as unknown as SuggestionCard;
    const masked = maskSuggestionCard(card);
    assert.equal(masked.amountLabel, m);
    assert.equal(masked.nextDueLabel, '9 dic');
    assert.deepEqual(masked.evidence, [
      { key: 'a', dateLabel: '9 nov', amountLabel: m },
    ]);
  });
});

describe('maskRecurringDetail', () => {
  it('masks every figure and flattens the months', () => {
    const view = {
      item: expense,
      originalLabel: 'Se cobra en USD: US$7.99',
      months: [
        {
          key: '2026-11',
          label: 'nov',
          amount: 219,
          amountLabel: '$219.00',
          charged: true,
          share: 1,
        },
      ],
      yearTotalLabel: '$219.00',
      averageLabel: '$219.00',
      upcoming: [{ id: 'o', dateLabel: '9 dic', amountLabel: '$219.00' }],
    } as RecurringDetailView;
    const masked = maskRecurringDetail(view);
    assert.equal(masked.item.amountLabel, m);
    assert.equal(masked.originalLabel, `Se cobra en USD: ${m}`);
    assert.equal(masked.months[0]!.amountLabel, m);
    assert.equal(masked.months[0]!.share, 0);
    assert.equal(masked.months[0]!.label, 'nov');
    assert.equal(masked.yearTotalLabel, m);
    assert.equal(masked.averageLabel, m);
    assert.deepEqual(masked.upcoming, [
      { id: 'o', dateLabel: '9 dic', amountLabel: m },
    ]);
  });
});

describe('maskCalendarSummary', () => {
  it('masks totals, months, bars and the progress', () => {
    const bar = {
      key: 'a',
      label: 'Nómina',
      value: 100,
      amount: '$100.00',
      percent: 100,
      count: 1,
    };
    const summary = {
      currency: 'MXN',
      monthLabel: 'diciembre',
      totals: {
        toPay: '$1.00',
        toPayCount: 1,
        paid: '$2.00',
        paidCount: 1,
        fixedMonthly: '$3.00',
        activeCount: 2,
      },
      months: [
        {
          key: '2026-12',
          label: 'dic',
          segments: [{ series: 'recurring', value: 100, amount: '$100.00' }],
          value: 100,
          total: '$100.00',
          percent: 100,
        },
      ],
      hasCardEstimate: false,
      byKind: [bar],
      byAccount: [bar],
      progress: {
        parts: [
          { part: 'paid', value: 1, amount: '$1.00', count: 1, percent: 50 },
        ],
        total: '$2.00',
        value: 2,
      },
    } as CalendarSummary;
    const masked = maskCalendarSummary(summary);
    assert.deepEqual(masked.totals, {
      ...summary.totals,
      toPay: m,
      paid: m,
      fixedMonthly: m,
    });
    assert.equal(masked.months[0]!.total, m);
    assert.equal(masked.months[0]!.segments[0]!.amount, m);
    assert.equal(masked.byKind[0]!.amount, m);
    assert.equal(masked.byAccount[0]!.label, 'Nómina');
    assert.equal(masked.progress.total, m);
    assert.equal(masked.progress.parts[0]!.amount, m);
    assert.equal(masked.progress.parts[0]!.count, 1);
  });
});

describe('maskRecurringAnalytics', () => {
  it('masks amounts and keeps the shares', () => {
    const slice = {
      key: 'a',
      label: 'Streaming',
      value: 219,
      amount: '$219.00',
      percent: 100,
      count: 1,
      color: 'var(--chart-1)',
    };
    const analytics = {
      currency: 'MXN',
      monthly: '$219.00',
      count: 1,
      byCategory: [slice],
      byKind: [slice],
      debts: { amount: '$0.00', count: 0 },
      essentials: {
        levels: [
          {
            level: 'dispensable',
            label: 'Prescindible',
            amount: '$219.00',
            value: 219,
            count: 1,
            percent: 100,
          },
        ],
        savings: '$219.00',
        savingsValue: 219,
        items: [
          {
            id: 'e',
            name: 'Netflix',
            category: null,
            amount: '$219.00',
            value: 219,
            level: 'dispensable',
            levelLabel: 'Prescindible',
            reason: 'Cuesta $219.00 y casi no lo usas',
          },
        ],
        pending: 0,
      },
    } as RecurringAnalytics;
    const masked = maskRecurringAnalytics(analytics);
    assert.equal(masked.monthly, m);
    assert.equal(masked.byCategory[0]!.amount, m);
    assert.equal(masked.byCategory[0]!.percent, 100);
    assert.equal(masked.byKind[0]!.value, 219);
    assert.equal(masked.debts.amount, m);
    assert.equal(masked.essentials.levels[0]!.amount, m);
    assert.equal(masked.essentials.levels[0]!.percent, 100);
    assert.equal(masked.essentials.savings, m);
    assert.equal(masked.essentials.items[0]!.amount, m);
    assert.equal(
      masked.essentials.items[0]!.reason,
      `Cuesta ${m} y casi no lo usas`,
    );
  });
});
