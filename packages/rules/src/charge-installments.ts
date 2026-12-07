/**
 * The stored installments of a financed purchase (`DebtChargeInstallment`):
 * built from its terms, rebuilt when the terms change (paid ones stay),
 * and the ways to make them add up to the purchase's total again. Pure:
 * the API writes what these return, and a device offline applies the same
 * rows (ids are deterministic, so both end up with the same ones).
 */
import { chargeDueDates, splitInstallments, type FinancedCharge } from './loan-math';
import type { ScheduleRule } from './schedule';

const cents = (n: number) => Math.round(n * 100) / 100;

/** A stored installment as the rules need it (amounts as Prisma or JSON give them). */
export interface InstallmentRow {
  id: string;
  number: number;
  /** Null: a personal loan's amount without a deadline. */
  dueDate: Date | null;
  amount: number | string | { toString(): string };
  editedAt?: Date | string | null;
}

/** An installment to write: its id, number, due date and amount. */
export interface PlannedInstallment {
  id: string;
  number: number;
  dueDate: Date;
  amount: number;
}

/**
 * An installment to write that may have no due date (a personal loan's
 * amount without a deadline) and, for personal loans, what is paid on it.
 */
export interface StoredPlan {
  id: string;
  number: number;
  dueDate: Date | null;
  amount: number;
  /** Personal loans: paid before the charge was registered (= amount). */
  paidAmount?: number;
}

/** The id of a charge's installment `number` (the API and devices agree on it). */
export const installmentId = (chargeId: string, number: number) => `${chargeId}#${number}`;

/** Its terms as `chargeDueDates` reads them. */
type Terms = Pick<FinancedCharge, 'date' | 'firstPaymentDate'> & {
  totalToRepay: number;
  installments: number;
};

/** Every installment of a charge from its terms (what the schedule always worked out). */
export function planInstallments(rule: ScheduleRule, chargeId: string, terms: Terms): PlannedInstallment[] {
  const dates = chargeDueDates(rule, terms);
  const amounts = splitInstallments(terms.totalToRepay, dates.length);
  return dates.map((dueDate, i) => ({
    id: installmentId(chargeId, i + 1),
    number: i + 1,
    dueDate,
    amount: amounts[i]!,
  }));
}

/**
 * Whether an installment is settled and must not change: one of the first
 * `installmentsPaid` (paid before registering the purchase) or one whose
 * due date's scheduled payment is paid.
 */
export function isInstallmentPaid(
  row: Pick<InstallmentRow, 'number' | 'dueDate'>,
  installmentsPaid: number,
  paidDates: ReadonlySet<number>,
): boolean {
  return row.number <= installmentsPaid || (row.dueDate !== null && paidDates.has(row.dueDate.getTime()));
}

/**
 * The installments after the purchase's terms changed: the ones really
 * paid (`paidDates`: due dates paid with a movement or in part) stay as
 * they are, the rest are worked out again (the dates from the terms, the
 * amounts splitting what is left of the total). Returns the rows to write
 * and the ids to delete (installments past the new count, not paid).
 */
export function rebuildInstallments(
  rule: ScheduleRule,
  chargeId: string,
  terms: Terms & { installmentsPaid?: number },
  existing: InstallmentRow[],
  paidDates: ReadonlySet<number>,
): { rows: PlannedInstallment[]; remove: string[] } {
  const planned = planInstallments(rule, chargeId, terms);
  // Paid before registering it isn't a payment: those follow the terms
  // (their history is rewritten from them). Only what was really paid stays.
  const kept = existing.filter(
    (row): row is InstallmentRow & { dueDate: Date } =>
      row.number > (terms.installmentsPaid ?? 0) && row.dueDate !== null && paidDates.has(row.dueDate.getTime()),
  );
  const keptNumbers = new Set(kept.map((row) => row.number));
  const open = planned.filter((row) => !keptNumbers.has(row.number));
  const left = cents(terms.totalToRepay - kept.reduce((sum, row) => sum + Number(row.amount), 0));
  const amounts = splitInstallments(Math.max(0, left), open.length);
  const rows: PlannedInstallment[] = [
    ...kept.map((row) => ({ id: row.id, number: row.number, dueDate: row.dueDate, amount: cents(Number(row.amount)) })),
    ...open.map((row, i) => ({ ...row, amount: amounts[i]! })),
  ].sort((a, b) => a.number - b.number);
  const numbers = new Set(rows.map((row) => row.number));
  return { rows, remove: existing.filter((row) => !numbers.has(row.number)).map((row) => row.id) };
}

/** What the installments add up to. */
export function installmentsTotal(rows: Pick<InstallmentRow, 'amount'>[]): number {
  return cents(rows.reduce((sum, row) => sum + Number(row.amount), 0));
}

/**
 * Spreads what the installments are off the purchase's total over the ones
 * still open (evenly, the cents left on the last one). Null when none is
 * open or a pending one would end at zero or less.
 */
export function spreadDifference(
  rows: InstallmentRow[],
  total: number,
  isPaid: (row: InstallmentRow) => boolean,
): StoredPlan[] | null {
  const open = rows.filter((row) => !isPaid(row)).sort((a, b) => a.number - b.number);
  if (open.length === 0) return null;
  const difference = cents(total - installmentsTotal(rows));
  const shares = splitInstallments(difference, open.length);
  const changed = open.map((row, i) => ({
    id: row.id,
    number: row.number,
    dueDate: row.dueDate,
    amount: cents(Number(row.amount) + shares[i]!),
  }));
  return changed.every((row) => row.amount > 0) ? changed : null;
}

/**
 * Where an installment may move: a due date of the loan strictly between
 * the previous installment's and the next one's (with `shiftFollowing` the
 * next ones move too, so only after the previous one). Dates as times.
 */
export function installmentDateFits(
  rows: Pick<InstallmentRow, 'number' | 'dueDate'>[],
  number: number,
  dueDate: Date,
  shiftFollowing: boolean,
): boolean {
  const time = dueDate.getTime();
  const timeOf = (row: Pick<InstallmentRow, 'dueDate'>) => (row.dueDate ? [row.dueDate.getTime()] : []);
  const previous = rows.filter((row) => row.number < number).flatMap(timeOf);
  const next = rows.filter((row) => row.number > number).flatMap(timeOf);
  if (previous.length > 0 && time <= Math.max(...previous)) return false;
  if (!shiftFollowing && next.length > 0 && time >= Math.min(...next)) return false;
  return true;
}

/**
 * Moves an installment to another due date of the loan; with
 * `shiftFollowing` the next ones keep their distance in due dates (`dates`:
 * the loan's due dates in order, covering where they land).
 */
export function moveInstallment(
  rows: InstallmentRow[],
  number: number,
  dueDate: Date,
  amount: number,
  shiftFollowing: boolean,
  dates: Date[],
): PlannedInstallment[] {
  const times = dates.map((d) => d.getTime());
  const target = rows.find((row) => row.number === number);
  if (!target) return [];
  const from = target.dueDate ? times.indexOf(target.dueDate.getTime()) : -1;
  const to = times.indexOf(dueDate.getTime());
  const steps = from >= 0 && to >= 0 ? to - from : 0;
  const changed: PlannedInstallment[] = [{ id: target.id, number, dueDate, amount: cents(amount) }];
  if (shiftFollowing && steps !== 0) {
    for (const row of rows.filter((r) => r.number > number).sort((a, b) => a.number - b.number)) {
      const at = row.dueDate ? times.indexOf(row.dueDate.getTime()) : -1;
      const moved = at >= 0 ? dates[at + steps] : undefined;
      if (!moved) continue;
      changed.push({ id: row.id, number: row.number, dueDate: moved, amount: cents(Number(row.amount)) });
    }
  }
  return changed;
}

// ── Personal loans: deadlines and the lender card's payment day ─────────

/**
 * When a personal loan's amount (charge) has to be paid:
 * - `none`: no deadline (one installment without a due date);
 * - `date`: one deadline (`installments` = 1, `firstPaymentDate`, no payment day);
 * - `months`: installments, on the lender card's `paymentDay` every month
 *   from `firstPaymentDate`'s month (older charges without a payment day
 *   follow the loan's monthly schedule).
 */
export type ChargeDuePlan = 'none' | 'date' | 'months';

export interface PersonalChargeTerms {
  date: Date;
  firstPaymentDate: Date | null;
  totalToRepay: number;
  installments: number | null;
  installmentsPaid?: number;
  paymentDay?: number | null;
}

export function duePlanOf(charge: Pick<PersonalChargeTerms, 'installments' | 'firstPaymentDate' | 'paymentDay'>): ChargeDuePlan {
  if (!charge.installments) return 'none';
  if (charge.paymentDay) return 'months';
  return charge.installments === 1 && charge.firstPaymentDate ? 'date' : 'months';
}

const lastDay = (year: number, month: number) => new Date(Date.UTC(year, month + 1, 0)).getUTCDate();

/** Day `day` of the month `months` after `month`'s, clamped to that month's last day (31 → Feb 28/29). */
export function onPaymentDay(month: Date, day: number, months = 0): Date {
  const total = month.getUTCMonth() + months;
  const year = month.getUTCFullYear() + Math.floor(total / 12);
  const index = ((total % 12) + 12) % 12;
  return new Date(Date.UTC(year, index, Math.min(Math.max(1, day), lastDay(year, index))));
}

/** `count` due dates on `paymentDay`, one per month from `firstMonth`'s month. */
export function paymentDayDates(firstMonth: Date, paymentDay: number, count: number): Date[] {
  return Array.from({ length: Math.max(0, count) }, (_, i) => onPaymentDay(firstMonth, paymentDay, i));
}

/**
 * The first month of a charge at months when none was given: the month
 * after its date (a card purchase is paid from the next statement on).
 */
export function defaultFirstMonth(date: Date): Date {
  return onPaymentDay(date, 1, 1);
}

/**
 * Every installment of a personal loan's charge: without deadline (one,
 * undated), with a deadline (one, on it), or at months (on the payment day,
 * or on the loan's schedule `rule` for charges without one). The first
 * `installmentsPaid` (paid before registering it) come paid.
 */
export function planPersonalInstallments(rule: ScheduleRule | null, chargeId: string, terms: PersonalChargeTerms): StoredPlan[] {
  const plan = duePlanOf(terms);
  const paidBefore = terms.installmentsPaid ?? 0;
  const withPaid = (rows: StoredPlan[]) =>
    rows.map((row) => (row.number <= paidBefore ? { ...row, paidAmount: row.amount } : { ...row, paidAmount: 0 }));
  if (plan === 'none') {
    return withPaid([{ id: installmentId(chargeId, 1), number: 1, dueDate: null, amount: cents(terms.totalToRepay) }]);
  }
  if (plan === 'date') {
    return withPaid([{ id: installmentId(chargeId, 1), number: 1, dueDate: terms.firstPaymentDate, amount: cents(terms.totalToRepay) }]);
  }
  const count = terms.installments!;
  if (terms.paymentDay || !rule) {
    const first = terms.firstPaymentDate ?? defaultFirstMonth(terms.date);
    const day = terms.paymentDay ?? first.getUTCDate();
    const amounts = splitInstallments(terms.totalToRepay, count);
    return withPaid(
      paymentDayDates(first, day, count).map((dueDate, i) => ({
        id: installmentId(chargeId, i + 1),
        number: i + 1,
        dueDate,
        amount: amounts[i]!,
      })),
    );
  }
  return withPaid(planInstallments(rule, chargeId, { ...terms, installments: count }));
}
