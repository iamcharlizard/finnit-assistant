import { strict as assert } from 'node:assert';
import { describe, it } from 'node:test';

import { testLocalizer } from '../i18n/testing';
import {
  activeScheduleFilters,
  buildChargeScheduleView,
  DEFAULT_SCHEDULE_FILTERS,
  filterSchedule,
  installmentDateOptions,
} from './charge-schedule-view';
import type { ScheduleRow } from './detail-view';
import type { ApiDebtCharge, ApiDebtDetail, ApiLoanScheduleItem } from './types';

const l = testLocalizer();
const iso = (day: string) => `${day}T00:00:00.000Z`;

const charge = {
  id: 'c1',
  description: 'Camas',
  principal: 400,
  totalToRepay: 400,
  installments: 2,
  installmentsPaid: 0,
  schedule: [
    { id: 'c1#1', version: 1, chargeId: 'c1', number: 1, dueDate: iso('2026-11-15'), amount: 200, editedAt: null },
    { id: 'c1#2', version: 3, chargeId: 'c1', number: 2, dueDate: iso('2026-12-15'), amount: 250, editedAt: iso('2026-11-20') },
  ],
} as unknown as ApiDebtCharge;

const item = (day: string, status: ApiLoanScheduleItem['status'], parts: { id: string; number: number }[]) =>
  ({
    dueDate: iso(day),
    originalDueDate: null,
    status,
    isHistorical: false,
    amount: 200,
    installments: parts.map((p) => ({ ...p, of: 2, amount: 200, description: 'Camas', chargeId: 'c1' })),
  }) as unknown as ApiLoanScheduleItem;

const schedule = [item('2026-11-15', 'paid', [{ id: 'c1#1', number: 1 }]), item('2026-12-15', 'upcoming', [{ id: 'c1#2', number: 2 }]), item('2027-01-15', 'upcoming', [])];
const debt = { name: 'Kueski', paymentFrequency: 'monthly', charges: [charge] } as unknown as ApiDebtDetail;

describe('a purchase payments', () => {
  it('lists them with their status and what they are off the total', () => {
    const view = buildChargeScheduleView(debt, charge, schedule, { today: '2026-11-30' }, l);
    assert.deepEqual(
      view.rows.map((r) => [r.id, r.status, r.editable, r.edited]),
      [
        ['c1#1', 'paid', false, false],
        ['c1#2', 'upcoming', true, true],
      ],
    );
    assert.equal(view.sum, 450);
    assert.equal(view.mismatch?.difference, 50);
    assert.equal(view.canSpread, true);
    assert.equal(view.hasEdits, true);
  });

  it('offers the loan due dates between its neighbours, not the paid ones', () => {
    const view = buildChargeScheduleView(debt, charge, schedule, { today: '2026-11-30' }, l);
    const options = installmentDateOptions(debt, schedule, view.rows, 2, false);
    assert.equal(options[0], '2026-12-15');
    assert.ok(options.includes('2027-01-15'));
    assert.ok(!options.includes('2026-11-15'));
  });
});

describe('payment table filters', () => {
  const row = (status: ScheduleRow['status'], dueDate: string, chargeId: string | null) =>
    ({ status, dueDate, originalDateLabel: null, parts: chargeId ? [{ chargeId }] : [] }) as unknown as ScheduleRow;
  const rows = [row('paid', '2026-10-15', 'a'), row('historical', '2026-10-31', 'b'), row('upcoming', '2026-11-15', 'a'), row('overdue', '2026-11-01', 'b')];

  it('hides what is paid by default and narrows by status, purchase and dates', () => {
    assert.equal(filterSchedule(rows, DEFAULT_SCHEDULE_FILTERS).length, 2);
    assert.equal(filterSchedule(rows, { ...DEFAULT_SCHEDULE_FILTERS, statuses: ['overdue'] }).length, 1);
    assert.equal(filterSchedule(rows, { ...DEFAULT_SCHEDULE_FILTERS, hidePaid: false, chargeId: 'a' }).length, 2);
    assert.equal(filterSchedule(rows, { ...DEFAULT_SCHEDULE_FILTERS, hidePaid: false, from: '2026-11-01', to: '2026-11-10' }).length, 1);
    assert.equal(activeScheduleFilters({ ...DEFAULT_SCHEDULE_FILTERS, hidePaid: false, chargeId: 'a' }), 2);
  });
});
