/**
 * "¿Cuándo hay que pagarlo?" for a personal loan's amount (its first one,
 * or one added later): without a deadline, on a date (money lent, or the
 * max payment date of the lender's card), or at months on the lender
 * card's payment day from a first month. Fields as typed, validation, the
 * due dates it gives and the API input. The API stores a deadline as one
 * installment due on it and the months as installments on the payment day
 * (`@finnit/rules/charge-installments`).
 */
import { duePlanOf, paymentDayDates } from '@finnit/rules/charge-installments';

import { dayKeyOf, isDayKey, type DayKey } from '../finance/dates';
import type { ApiDebt, ApiDebtCharge, LendingMethod } from './types';

export type ChargeWhen = 'none' | 'date' | 'months';

export const CHARGE_WHENS = [
  'none',
  'date',
  'months',
] as const satisfies ReadonlyArray<ChargeWhen>;

export interface ChargeDueFields {
  when: ChargeWhen;
  /** 'date': the deadline, 'YYYY-MM-DD'. */
  dueDate: string;
  /** 'months': the lender card's payment day, '1'–'31'. */
  paymentDay: string;
  /** 'months': the month of the first installment, 'YYYY-MM'. */
  firstMonth: string;
}

export type ChargeDueField = keyof ChargeDueFields;

export type ChargeDueErrorCode =
  | 'dueDateRequired'
  | 'dueDateBeforeDate'
  | 'paymentDayRequired'
  | 'paymentDayInvalid'
  | 'firstMonthRequired'
  | 'firstMonthBeforeDate'
  | 'monthsNeedCard';

export type ChargeDueErrors = Partial<
  Record<ChargeDueField, ChargeDueErrorCode>
>;

/** Whether a loan's amounts take a "when": personal loans without an agreed payment. */
export function asksChargeDue(
  debt:
    | Pick<ApiDebt, 'loanType' | 'installmentAmount'>
    | { loanType: string | null; installmentAmount?: number | null },
): boolean {
  return (
    debt.loanType === 'personal' &&
    (debt.installmentAmount === null || debt.installmentAmount === undefined)
  );
}

/** The choices for how it was lent: at months only with the lender's credit card. */
export function chargeWhenChoices(
  method: LendingMethod | '' | null | undefined,
): ChargeWhen[] {
  return method === 'credit_card'
    ? ['none', 'date', 'months']
    : ['none', 'date'];
}

const MONTH = /^(\d{4})-(\d{2})$/;
const isMonthKey = (value: string) =>
  MONTH.test(value) &&
  Number(value.slice(5)) >= 1 &&
  Number(value.slice(5)) <= 12;

/** The month after a day, 'YYYY-MM' (the default first month of a card purchase). */
export function monthAfter(day: DayKey): string {
  const [year, month] = [Number(day.slice(0, 4)), Number(day.slice(5, 7))];
  return month === 12
    ? `${year + 1}-01`
    : `${year}-${String(month + 1).padStart(2, '0')}`;
}

export function newChargeDue(date: DayKey): ChargeDueFields {
  return {
    when: 'none',
    dueDate: '',
    paymentDay: '',
    firstMonth: monthAfter(date),
  };
}

/** The "when" of a stored charge (older ones at months take their first date's day). */
export function chargeDueOf(
  charge: Pick<
    ApiDebtCharge,
    'date' | 'installments' | 'firstPaymentDate' | 'paymentDay' | 'schedule'
  >,
): ChargeDueFields {
  const first =
    charge.firstPaymentDate ??
    charge.schedule?.find((row) => row.dueDate)?.dueDate ??
    null;
  const plan = duePlanOf({
    installments: charge.installments,
    firstPaymentDate: first ? new Date(first) : null,
    paymentDay: charge.paymentDay ?? null,
  });
  const date = dayKeyOf(charge.date);
  if (plan === 'none') return newChargeDue(date);
  if (plan === 'date')
    return {
      when: 'date',
      dueDate: dayKeyOf(first!),
      paymentDay: '',
      firstMonth: monthAfter(date),
    };
  const firstDay = first ? dayKeyOf(first) : null;
  return {
    when: 'months',
    dueDate: '',
    paymentDay: String(
      charge.paymentDay ?? (firstDay ? Number(firstDay.slice(8)) : ''),
    ),
    firstMonth: firstDay ? firstDay.slice(0, 7) : monthAfter(date),
  };
}

const parseDay = (text: string): number | null =>
  /^\d{1,2}$/.test(text.trim()) ? Number(text.trim()) : null;

/**
 * Checks the "when" of an amount lent on `date` ('' = unknown). Months
 * need the lender's credit card (`method`) when given.
 */
export function validateChargeDue(
  fields: ChargeDueFields,
  { date, method }: { date: string; method?: LendingMethod | '' | null },
): ChargeDueErrors {
  const errors: ChargeDueErrors = {};
  if (fields.when === 'date') {
    if (!isDayKey(fields.dueDate)) errors.dueDate = 'dueDateRequired';
    else if (isDayKey(date) && fields.dueDate < date)
      errors.dueDate = 'dueDateBeforeDate';
  }
  if (fields.when === 'months') {
    if (
      method !== undefined &&
      method !== null &&
      method !== '' &&
      method !== 'credit_card'
    )
      errors.when = 'monthsNeedCard';
    const day = parseDay(fields.paymentDay);
    if (!fields.paymentDay.trim()) errors.paymentDay = 'paymentDayRequired';
    else if (day === null || day < 1 || day > 31)
      errors.paymentDay = 'paymentDayInvalid';
    if (!isMonthKey(fields.firstMonth))
      errors.firstMonth = 'firstMonthRequired';
    else if (
      isDayKey(date) &&
      !errors.paymentDay &&
      (chargeDueDates(fields, 1)[0] ?? date) < date
    )
      errors.firstMonth = 'firstMonthBeforeDate';
  }
  return errors;
}

/**
 * Its due dates ('YYYY-MM-DD'): none, the deadline, or `installments` on
 * the payment day (clamped to the month's end) from the first month.
 */
export function chargeDueDates(
  fields: ChargeDueFields,
  installments: number | null,
): DayKey[] {
  if (fields.when === 'date')
    return isDayKey(fields.dueDate) ? [fields.dueDate] : [];
  if (
    fields.when !== 'months' ||
    !installments ||
    !isMonthKey(fields.firstMonth)
  )
    return [];
  const day = parseDay(fields.paymentDay);
  if (day === null || day < 1 || day > 31) return [];
  return paymentDayDates(
    new Date(`${fields.firstMonth}-01T00:00:00.000Z`),
    day,
    installments,
  ).map((d) => dayKeyOf(d.toISOString()));
}

/**
 * The input fields of a valid "when" (AddDebtChargeInput /
 * PersonalChargeTermsInput): `dueDate`, or `paymentDay` +
 * `firstPaymentDate` (the first month's first day; the installments come
 * from the form), or nothing.
 */
export function chargeDueInput(
  fields: ChargeDueFields,
): Record<string, unknown> {
  if (fields.when === 'date') return { dueDate: fields.dueDate };
  if (fields.when === 'months')
    return {
      paymentDay: parseDay(fields.paymentDay),
      firstPaymentDate: `${fields.firstMonth}-01`,
    };
  return {};
}
