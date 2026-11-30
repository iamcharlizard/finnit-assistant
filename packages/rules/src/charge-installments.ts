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
  dueDate: Date;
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
  return row.number <= installmentsPaid || paidDates.has(row.dueDate.getTime());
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
  const kept = existing.filter((row) => row.number > (terms.installmentsPaid ?? 0) && paidDates.has(row.dueDate.getTime()));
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
): PlannedInstallment[] | null {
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
  const previous = rows.filter((row) => row.number < number).map((row) => row.dueDate.getTime());
  const next = rows.filter((row) => row.number > number).map((row) => row.dueDate.getTime());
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
  const from = times.indexOf(target.dueDate.getTime());
  const to = times.indexOf(dueDate.getTime());
  const steps = from >= 0 && to >= 0 ? to - from : 0;
  const changed: PlannedInstallment[] = [{ id: target.id, number, dueDate, amount: cents(amount) }];
  if (shiftFollowing && steps !== 0) {
    for (const row of rows.filter((r) => r.number > number).sort((a, b) => a.number - b.number)) {
      const at = times.indexOf(row.dueDate.getTime());
      const moved = at >= 0 ? dates[at + steps] : undefined;
      if (!moved) continue;
      changed.push({ id: row.id, number: row.number, dueDate: moved, amount: cents(Number(row.amount)) });
    }
  }
  return changed;
}
