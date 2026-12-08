import { strict as assert } from 'node:assert';
import { describe, it } from 'node:test';

import { MASKED_AMOUNT } from '../finance/mask';
import {
  maskChargeScheduleView,
  type ChargeScheduleView,
} from './charge-schedule-view';
import { maskLoanDetailView, type LoanDetailView } from './detail-view';
import {
  maskLenderPaymentView,
  maskLenderPreview,
  maskLenderReopenView,
  type LenderPaymentView,
  type LenderReopenView,
} from './lender-payment';
import type { ApiDebt, ApiDebtDetail } from './types';
import { maskDebtsView, type DebtItem, type DebtsView } from './view';

const m = MASKED_AMOUNT;

describe('maskDebtsView', () => {
  it('masks the totals and each card, keeping rates, dates and percents', () => {
    const debt = { id: 'd', name: 'Auto' } as ApiDebt;
    const item = {
      id: 'd',
      debt,
      name: 'Auto',
      remaining: '$80,000.00',
      principal: '$100,000.00',
      paid: '$20,000.00',
      paidPercent: 20,
      rate: '12.5%',
      minPayment: '$3,000.00',
      dueLabel: '15 dic',
      nextPayment: '15 dic',
      historicalPaid: null,
    } as DebtItem;
    const view = {
      totals: {
        owed: '$80,000.00',
        minimums: '$3,000.00',
        weightedRate: '12.5%',
        withoutRate: 0,
        active: 1,
        paidOff: 0,
      },
      debts: [item],
    } as unknown as DebtsView;
    const masked = maskDebtsView(view);
    assert.deepEqual(masked.totals, {
      ...view.totals,
      owed: m,
      minimums: m,
    });
    const [card] = masked.debts;
    assert.equal(card!.remaining, m);
    assert.equal(card!.principal, m);
    assert.equal(card!.paid, m);
    assert.equal(card!.minPayment, m);
    assert.equal(card!.historicalPaid, null);
    assert.equal(card!.rate, '12.5%');
    assert.equal(card!.paidPercent, 20);
    assert.equal(card!.dueLabel, '15 dic');
    assert.equal(card!.debt, debt);
  });
});

describe('maskLoanDetailView', () => {
  const debt = { id: 'd', name: 'Auto' } as ApiDebtDetail;
  const view = {
    id: 'd',
    name: 'Auto',
    debt,
    remaining: '$800.00',
    totalOwed: '$1,000.00',
    paid: '$200.00',
    historicalPaid: null,
    paidPercent: 20,
    interest: '$100.00',
    termsLabel: '12 pagos mensuales de $90.00',
    rate: '12%',
    next: { dateLabel: '15 dic', amountLabel: '$90.00', overdue: false },
    schedule: [
      {
        key: 'r1',
        dateLabel: '15 dic 2026',
        amountLabel: '$90.00',
        amount: 90,
        partialLabel: 'Pagado $10.00 de $90.00',
        balanceLabel: '$710.00',
        parts: [{ label: 'Pantalla 01/03', amount: 90, amountLabel: '$90.00' }],
      },
    ],
    paidShare: {
      paid: 200,
      paidLabel: '$200.00',
      pending: 800,
      pendingLabel: '$800.00',
      totalLabel: '$1,000.00',
      percent: 20,
    },
    outstanding: {
      payoffLabel: '$700.00',
      totalLabel: '$800.00',
      savingLabel: '$100.00',
      parts: [{ key: 'principal', amount: 700, amountLabel: '$700.00' }],
    },
    facts: [
      { key: 'rate', label: 'Tasa', value: '12%' },
      { key: 'principal', label: 'Monto', value: '$1,000.00' },
    ],
    charges: [{ id: 'c', principal: '$500.00', total: '$550.00' }],
    lent: [{ key: 'l', amount: '$500.00', remainingLabel: 'Falta $50.00' }],
    payments: [{ id: 'p', dateLabel: '15 nov 2026', amount: '$200.00' }],
  } as unknown as LoanDetailView;
  const masked = maskLoanDetailView(view);

  it('masks the summary, the schedule and every list', () => {
    assert.equal(masked.remaining, m);
    assert.equal(masked.totalOwed, m);
    assert.equal(masked.interest, m);
    assert.equal(masked.termsLabel, `12 pagos mensuales de ${m}`);
    assert.equal(masked.next!.amountLabel, m);
    const [row] = masked.schedule;
    assert.equal(row!.amountLabel, m);
    assert.equal(row!.partialLabel, `Pagado ${m} de ${m}`);
    assert.equal(row!.balanceLabel, m);
    assert.equal(row!.parts[0]!.amountLabel, m);
    assert.equal(masked.paidShare.totalLabel, m);
    assert.equal(masked.outstanding.parts[0]!.amountLabel, m);
    assert.equal(masked.facts[1]!.value, m);
    assert.equal(masked.charges[0]!.total, m);
    assert.equal(masked.lent[0]!.remainingLabel, `Falta ${m}`);
    assert.equal(masked.payments[0]!.amount, m);
  });

  it('keeps dates, rates, percents, numbers and the debt', () => {
    assert.equal(masked.name, 'Auto');
    assert.equal(masked.rate, '12%');
    assert.equal(masked.paidPercent, 20);
    assert.equal(masked.next!.dateLabel, '15 dic');
    assert.equal(masked.schedule[0]!.amount, 90);
    assert.equal(masked.schedule[0]!.parts[0]!.label, 'Pantalla 01/03');
    assert.equal(masked.facts[0]!.value, '12%');
    assert.equal(masked.payments[0]!.dateLabel, '15 nov 2026');
    assert.equal(masked.debt, debt);
  });
});

describe('maskChargeScheduleView', () => {
  it("masks a purchase's payments", () => {
    const view = {
      chargeId: 'c',
      title: 'Pantalla',
      rows: [
        {
          number: 1,
          dateLabel: '15 dic 2026',
          amount: 100,
          amountLabel: '$100.00',
        },
      ],
      total: 300,
      totalLabel: '$300.00',
      sum: 300,
      sumLabel: '$300.00',
      mismatch: { difference: 1, differenceLabel: '$1.00' },
      progressLabel: '1 de 3 pagados',
    } as unknown as ChargeScheduleView;
    const masked = maskChargeScheduleView(view);
    assert.equal(masked.rows[0]!.amountLabel, m);
    assert.equal(masked.rows[0]!.amount, 100);
    assert.equal(masked.totalLabel, m);
    assert.equal(masked.sumLabel, m);
    assert.equal(masked.mismatch!.differenceLabel, m);
    assert.equal(masked.progressLabel, '1 de 3 pagados');
  });
});

describe('lender payment masks', () => {
  const item = {
    id: 'i',
    concept: 'Lavadora 02/06',
    dateLabel: '15 dic',
    due: 500,
    dueLabel: 'Falta $500.00',
    paidLabel: 'Pagado $300.00 de $800.00',
    progress: 0.375,
  };
  const view = {
    lenderName: 'Oscar',
    title: 'Pagar a Oscar',
    totalDue: 500,
    owedLabel: 'Te falta $500.00',
    loans: [
      {
        debtId: 'd',
        name: 'Lavadora',
        balance: 500,
        balanceLabel: '$500.00',
        items: [item],
      },
    ],
    items: [item],
    extras: [],
  } as unknown as LenderPaymentView;

  it("masks what is owed and each item's labels", () => {
    const masked = maskLenderPaymentView(view);
    assert.equal(masked.owedLabel, `Te falta ${m}`);
    assert.equal(masked.title, 'Pagar a Oscar');
    assert.equal(masked.loans[0]!.balanceLabel, m);
    assert.equal(masked.loans[0]!.items[0]!.dueLabel, `Falta ${m}`);
    assert.equal(masked.items[0]!.paidLabel, `Pagado ${m} de ${m}`);
    assert.equal(masked.items[0]!.due, 500);
    assert.equal(masked.items[0]!.concept, 'Lavadora 02/06');
  });

  it('masks a reopening and a preview', () => {
    const reopen = {
      title: 'Reabrir pago',
      reopenedIds: [],
      freed: 300,
      note: 'Los $300.00 de este pago pasan a otro pago de Oscar.',
      nothingToMove: false,
      receivers: view,
    } as LenderReopenView;
    const masked = maskLenderReopenView(reopen);
    assert.equal(
      masked.note,
      `Los ${m} de este pago pasan a otro pago de Oscar.`,
    );
    assert.equal(masked.receivers.owedLabel, `Te falta ${m}`);
    assert.deepEqual(
      maskLenderPreview({
        note: 'Sobran $50.00',
        coversLabel: 'Cubre $450.00',
        surplus: 50,
      }),
      { note: `Sobran ${m}`, coversLabel: `Cubre ${m}`, surplus: 50 },
    );
    assert.deepEqual(maskLenderPreview({ note: null }), { note: null });
  });
});
