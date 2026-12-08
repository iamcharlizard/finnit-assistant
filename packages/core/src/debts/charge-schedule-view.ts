/**
 * A financed purchase's payments (its stored installments) for the sheet
 * and dialog that list and edit them, the days an installment may move to,
 * and the filters of the loan's payment table. Pure: the web and the app
 * render what these return.
 */
import { RecurringFrequency } from '@finnit/rules/enums';
import { dueDatesAfter } from '@finnit/rules/schedule';

import { dayKeyOf, fullDate, type DayKey } from '../finance/dates';
import { MASKED_AMOUNT, maskRowLabels } from '../finance/mask';
import { DEFAULT_CURRENCY, formatMoney } from '../finance/money';
import type { Localizer } from '../i18n/translator';
import type { ScheduleRow, ScheduleRowStatus } from './detail-view';
import type {
  ApiDebtCharge,
  ApiDebtDetail,
  ApiLoanScheduleItem,
} from './types';

const cents = (n: number) => Math.round(n * 100) / 100;
const CENT = 0.005;

/** Where an installment stands. */
export type ChargeInstallmentStatus =
  | 'paid'
  | 'historical'
  | 'upcoming'
  | 'overdue';

export interface ChargeInstallmentRow {
  /** The stored installment; null while worked out from the terms (not editable yet). */
  id: string | null;
  version: number | null;
  number: number;
  of: number;
  dueDate: DayKey;
  /** With the year. */
  dateLabel: string;
  amount: number;
  amountLabel: string;
  status: ChargeInstallmentStatus;
  /** Open and stored: its day and amount can change. */
  editable: boolean;
  /** The user changed its day or amount. */
  edited: boolean;
}

export interface ChargeScheduleView {
  chargeId: string;
  /** Its description, or the loan's name. */
  title: string;
  rows: ChargeInstallmentRow[];
  total: number;
  totalLabel: string;
  sum: number;
  sumLabel: string;
  /** Its installments don't add up to its total: by how much (positive: more than the total). */
  mismatch: { difference: number; differenceLabel: string } | null;
  /** Some installment is still open (the difference can be spread). */
  canSpread: boolean;
  /** Some open installment was changed by the user (new terms would drop that). */
  hasEdits: boolean;
  /** "2 de 4 pagados". */
  progressLabel: string;
}

/** The loan's payment that holds an installment (by its stored id, else by purchase and number). */
function holder(
  schedule: ApiLoanScheduleItem[],
  chargeId: string,
  id: string | null,
  number: number,
) {
  return schedule.find((item) =>
    (item.installments ?? []).some((part) =>
      id && part.id
        ? part.id === id
        : part.chargeId === chargeId && part.number === number,
    ),
  );
}

/** A purchase's payments: stored ones, else those the loan's schedule lists for it. */
export function buildChargeScheduleView(
  debt: ApiDebtDetail,
  charge: ApiDebtCharge,
  schedule: ApiLoanScheduleItem[],
  { today }: { today: DayKey },
  { locale, t }: Localizer,
): ChargeScheduleView {
  const money = (n: number) => formatMoney(n, DEFAULT_CURRENCY, locale);
  // An amount without a deadline has no row on the schedule.
  const stored = (charge.schedule ?? []).filter(
    (row): row is typeof row & { dueDate: string } => row.dueDate !== null,
  );
  const status = (
    number: number,
    id: string | null,
    day: DayKey,
  ): ChargeInstallmentStatus => {
    if (number <= charge.installmentsPaid) return 'historical';
    const item = holder(schedule, charge.id, id, number);
    if (item?.status === 'paid')
      return item.isHistorical ? 'historical' : 'paid';
    return day < today ? 'overdue' : 'upcoming';
  };
  const base =
    stored.length > 0
      ? stored.map((row) => ({
          id: row.id,
          version: row.version ?? null,
          number: row.number,
          of: Math.max(charge.installments ?? 0, stored.length),
          dueDate: dayKeyOf(row.dueDate),
          amount: row.amount,
          edited: Boolean(row.editedAt),
        }))
      : schedule.flatMap((item) =>
          (item.installments ?? [])
            .filter((part) => part.chargeId === charge.id)
            .map((part) => ({
              id: null,
              version: null,
              number: part.number,
              of: part.of,
              dueDate: dayKeyOf(item.originalDueDate ?? item.dueDate),
              amount: part.amount,
              edited: false,
            })),
        );
  const rows = base
    .sort((a, b) => a.number - b.number)
    .map((row): ChargeInstallmentRow => {
      const state = status(row.number, row.id, row.dueDate);
      return {
        ...row,
        dateLabel: fullDate(row.dueDate, locale),
        amountLabel: money(row.amount),
        status: state,
        editable:
          row.id !== null && (state === 'upcoming' || state === 'overdue'),
      };
    });
  const sum = cents(rows.reduce((total, row) => total + row.amount, 0));
  const difference = cents(sum - charge.totalToRepay);
  const paidCount = rows.filter(
    (row) => row.status === 'paid' || row.status === 'historical',
  ).length;
  return {
    chargeId: charge.id,
    title: charge.description ?? debt.name,
    rows,
    total: charge.totalToRepay,
    totalLabel: money(charge.totalToRepay),
    sum,
    sumLabel: money(sum),
    mismatch:
      stored.length > 0 && Math.abs(difference) > CENT
        ? { difference, differenceLabel: money(Math.abs(difference)) }
        : null,
    canSpread: rows.some((row) => row.editable),
    hasEdits: rows.some((row) => row.edited && row.editable),
    progressLabel: t('debts.chargeSchedule.progress', {
      paid: paidCount,
      count: rows.length,
    }),
  };
}

/**
 * The days an installment may move to: the loan's due dates after the
 * previous installment's (and before the next one's unless the next ones
 * move too), leaving out those already paid. Its own day comes first.
 */
export function installmentDateOptions(
  debt: Pick<ApiDebtDetail, 'paymentFrequency'>,
  schedule: ApiLoanScheduleItem[],
  rows: Pick<ChargeInstallmentRow, 'number' | 'dueDate'>[],
  number: number,
  shiftFollowing: boolean,
): DayKey[] {
  const own = rows.find((row) => row.number === number);
  if (!own) return [];
  const dayOf = (item: ApiLoanScheduleItem) =>
    dayKeyOf(item.originalDueDate ?? item.dueDate);
  const paid = new Set(
    schedule.filter((item) => item.status === 'paid').map(dayOf),
  );
  const known = [...new Set(schedule.map(dayOf))].sort();
  // Past the loan's last date: more of its due dates, by its frequency.
  const last = known.at(-1);
  if (last && debt.paymentFrequency) {
    const rule = {
      frequency: debt.paymentFrequency as RecurringFrequency,
      interval: 1,
      startDate: new Date(`${known[0]}T00:00:00.000Z`),
    };
    for (const date of dueDatesAfter(
      rule,
      new Date(`${last}T00:00:00.000Z`),
      24,
    ))
      known.push(dayKeyOf(date));
  }
  const previous = rows
    .filter((row) => row.number < number)
    .map((row) => row.dueDate)
    .sort()
    .at(-1);
  const next = rows
    .filter((row) => row.number > number)
    .map((row) => row.dueDate)
    .sort()[0];
  const options = known.filter(
    (day) =>
      day !== own.dueDate &&
      !paid.has(day) &&
      (!previous || day > previous) &&
      (shiftFollowing || !next || day < next),
  );
  return [own.dueDate, ...options];
}

// ── The loan's payment table: filters ───────────────────────────────────

/** What the payment table can be narrowed to. */
export type ScheduleStatusFilter =
  | 'pending'
  | 'overdue'
  | 'paid'
  | 'historical'
  | 'skipped'
  | 'moved';

export const SCHEDULE_STATUS_FILTERS: readonly ScheduleStatusFilter[] = [
  'pending',
  'overdue',
  'paid',
  'historical',
  'skipped',
  'moved',
];

export interface ScheduleFilters {
  /** Hide what is paid (also paid before registering it). */
  hidePaid: boolean;
  /** Any of these (none: all). */
  statuses: ScheduleStatusFilter[];
  /** Only the payments with an installment of this purchase. */
  chargeId: string | null;
  from: DayKey | null;
  to: DayKey | null;
}

export const DEFAULT_SCHEDULE_FILTERS: ScheduleFilters = {
  hidePaid: true,
  statuses: [],
  chargeId: null,
  from: null,
  to: null,
};

const STATUS_MATCH: Record<
  ScheduleStatusFilter,
  (row: ScheduleRow) => boolean
> = {
  pending: (row) => row.status === 'upcoming' || row.status === 'projected',
  overdue: (row) => row.status === 'overdue',
  paid: (row) => row.status === 'paid',
  historical: (row) => row.status === 'historical',
  skipped: (row) => row.status === 'skipped',
  moved: (row) => row.originalDateLabel !== null,
};

const PAID: ReadonlySet<ScheduleRowStatus> = new Set(['paid', 'historical']);

export function filterSchedule(
  rows: ScheduleRow[],
  filters: ScheduleFilters,
): ScheduleRow[] {
  return rows.filter(
    (row) =>
      !(filters.hidePaid && PAID.has(row.status)) &&
      (filters.statuses.length === 0 ||
        filters.statuses.some((status) => STATUS_MATCH[status](row))) &&
      (!filters.chargeId ||
        row.parts.some((part) => part.chargeId === filters.chargeId)) &&
      (!filters.from || row.dueDate >= filters.from) &&
      (!filters.to || row.dueDate <= filters.to),
  );
}

/** How many filters are set beyond the default (for a badge on the filter button). */
export function activeScheduleFilters(filters: ScheduleFilters): number {
  return (
    (filters.hidePaid ? 0 : 1) +
    filters.statuses.length +
    (filters.chargeId ? 1 : 0) +
    (filters.from ? 1 : 0) +
    (filters.to ? 1 : 0)
  );
}

/** The purchases a table can be narrowed to (those paid in installments). */
export function schedulePurchaseOptions(
  debt: ApiDebtDetail,
  t: Localizer['t'],
): { value: string; label: string }[] {
  return debt.charges
    .filter((charge) => charge.installments)
    .map((charge) => ({
      value: charge.id,
      label: charge.description ?? t('debts.detail.chargeUntitled'),
    }));
}

/** A purchase's payments with their amounts hidden ("ocultar montos"). */
export function maskChargeScheduleView(
  view: ChargeScheduleView,
): ChargeScheduleView {
  return {
    ...view,
    rows: view.rows.map(maskRowLabels),
    totalLabel: MASKED_AMOUNT,
    sumLabel: MASKED_AMOUNT,
    mismatch: view.mismatch
      ? { ...view.mismatch, differenceLabel: MASKED_AMOUNT }
      : null,
  };
}
