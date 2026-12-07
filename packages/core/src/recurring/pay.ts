/**
 * Paying a scheduled payment (a recurring expense's or a loan's) with an
 * expense: "Registrar gasto" from the payment, and "Es el pago de…" in the
 * expense form. The form lists the payments an expense can pay; saving
 * creates the expense and marks the payment paid with it (a loan's goes
 * through `recordDebtPayment`, which also records the loan payment). Shared
 * by the web and the mobile app; both writes run on the device too.
 */
import { doubtfulOccurrenceMatches } from '@finnit/rules/statement-matching';

import {
  loadDebtLender,
  loadLenderPaymentItems,
  recordLenderPayment,
  RECORD_DEBT_PAYMENT_MUTATION,
} from '../debts/api';
import {
  lenderPaymentForExpense,
  type LenderDialogPrefill,
} from '../debts/lender-payment';
import { LINK_LOAN_PAYMENT_MUTATION } from '../debts/links';
import {
  addDays,
  dayKeyOf,
  relativeDayLabel,
  shortDate,
  type DayKey,
} from '../finance/dates';
import { formatMoney } from '../finance/money';
import type { GqlRunner } from '../graphql/request';
import type { Localizer } from '../i18n/translator';
import { CREATE_TRANSACTION_MUTATION } from '../new-entry/graphql';
import type { CreateTransactionPayload, EntryDraft } from '../new-entry/form';
import { payWithExpense } from './api';
import { RECURRING_PAYMENT_FIELDS, type ApiRecurringPayment } from './types';
import type { PaymentItem } from './view';

/** How far back and ahead the form looks for payments to pay. */
const PAST_DAYS = 62;
const AHEAD_DAYS = 31;

export const PAYABLE_PAYMENTS_QUERY = `query PayablePayments($from: DateTime!, $to: DateTime!) {
  upcomingPayments(from: $from, to: $to) { ${RECURRING_PAYMENT_FIELDS} }
}`;

export interface PayablePaymentsResult {
  upcomingPayments: ApiRecurringPayment[];
}

/** Around today, and reaching `around` (the payment the form comes from). */
export function payableVariables(today: DayKey, around?: DayKey) {
  let from = addDays(today, -PAST_DAYS);
  let to = addDays(today, AHEAD_DAYS);
  if (around && around < from) from = around;
  if (around && around > to) to = around;
  return { from: `${from}T00:00:00.000Z`, to: `${to}T23:59:59.999Z` };
}

/** A payment an expense can pay, as the form lists it. */
export interface PayableOption {
  occurrenceId: string;
  /** Set for a loan's payment. */
  debtId: string | null;
  expenseId: string;
  name: string;
  day: DayKey;
  /** "Netflix · 12 dic" */
  label: string;
  /** "Vence mañana · 12 dic" */
  dateLabel: string;
  amount: number;
  currency: string;
  amountLabel: string;
  accountId: string | null;
  categoryId: string | null;
  /** Already marked paid without an expense: this one only gets linked. */
  paidWithoutExpense: boolean;
  /** What identifies it in a movement's text (see `paymentMatchFor`). */
  merchantPattern: string | null;
  isVariableAmount: boolean;
  originalCurrency: string | null;
}

/**
 * The payments an expense can pay: open ones (upcoming, overdue, missed)
 * and those marked paid without an expense (not loans'), closest to today
 * first. Reminder-only expenses have no payment state.
 */
export function payableOptions(
  payments: ApiRecurringPayment[],
  today: DayKey,
  { locale, t }: Localizer,
): PayableOption[] {
  return payments
    .filter((p) => {
      if (!p.occurrenceId || p.status === null) return false;
      if (p.status === 'upcoming' || p.status === 'missed') return true;
      return (
        p.status === 'paid' && !p.transactionId && !p.recurringExpense.debtId
      );
    })
    .map((p): PayableOption => {
      const expense = p.recurringExpense;
      const day = dayKeyOf(p.dueDate);
      return {
        occurrenceId: p.occurrenceId!,
        debtId: expense.debtId ?? null,
        expenseId: expense.id,
        name: expense.name,
        day,
        label: `${expense.name} · ${shortDate(day, locale)}`,
        dateLabel: t('finance.payment.when', {
          relative: relativeDayLabel(day, today, locale),
          date: shortDate(day, locale),
        }),
        amount: p.expectedAmount,
        currency: expense.currency,
        amountLabel: formatMoney(p.expectedAmount, expense.currency, locale),
        accountId: expense.accountId ?? null,
        categoryId: expense.categoryId ?? null,
        paidWithoutExpense: p.status === 'paid',
        merchantPattern: expense.merchantPattern ?? null,
        isVariableAmount: expense.isVariableAmount,
        originalCurrency: expense.originalCurrency ?? null,
      };
    })
    .sort(
      (a, b) =>
        distance(a.day, today) - distance(b.day, today) ||
        a.name.localeCompare(b.name, locale),
    );
}

/** A payment on the calendar or a list, as the expense form takes it. */
export function payableOfItem(
  item: PaymentItem,
  { locale }: Pick<Localizer, 'locale'>,
): PayableOption | null {
  if (!item.occurrenceId) return null;
  return {
    occurrenceId: item.occurrenceId,
    debtId: item.debtId,
    expenseId: item.expenseId,
    name: item.name,
    day: item.day,
    label: `${item.name} · ${shortDate(item.day, locale)}`,
    dateLabel: item.dateLabel,
    amount: item.amount,
    currency: item.currency,
    amountLabel: formatMoney(item.amount, item.currency, locale),
    accountId: item.accountId,
    categoryId: item.categoryId,
    paidWithoutExpense: item.paidWithoutExpense,
    merchantPattern: null,
    isVariableAmount: false,
    originalCurrency: null,
  };
}

/**
 * An expense just recorded by hand that looks like a pending payment
 * ("¿Es el pago de Netflix del 12 dic?"): its text names the payment, its
 * date is near and its amount close (the same rule the bank sync uses for
 * doubtful matches, asking also when it fits). Null when none does.
 */
export function paymentMatchFor(
  expense: { amount: number; currency: string; date: DayKey; text: string },
  options: PayableOption[],
): PayableOption | null {
  const candidates = options.filter(
    (o) => o.currency === expense.currency || o.originalCurrency,
  );
  const [match] = doubtfulOccurrenceMatches(
    [
      {
        id: 'new',
        date: new Date(`${expense.date}T00:00:00.000Z`),
        amount: expense.amount,
        text: expense.text,
      },
    ],
    candidates.map((o) => ({
      id: o.occurrenceId,
      dueDate: new Date(`${o.day}T00:00:00.000Z`),
      expectedAmount: o.amount,
      expenseName: o.name,
      merchantPattern: o.merchantPattern,
      isVariableAmount: o.isVariableAmount,
      originalCurrency: o.originalCurrency,
    })),
    { includeClear: true },
  );
  return match
    ? (candidates.find((o) => o.occurrenceId === match.occurrenceId) ?? null)
    : null;
}

/** Links an expense already saved to the payment it paid (a loan's or a recurring one's). */
export async function linkExpenseToPayment(
  option: PayableOption,
  transactionId: string,
  run: GqlRunner,
): Promise<void> {
  if (option.debtId) {
    await run(LINK_LOAN_PAYMENT_MUTATION, {
      occurrenceId: option.occurrenceId,
      transactionId,
    });
  } else {
    await payWithExpense(option.occurrenceId, transactionId, run);
  }
}

const distance = (day: DayKey, today: DayKey) =>
  Math.abs(Date.parse(day) - Date.parse(today));

/**
 * The expense form paying this payment: what is still empty takes the
 * payment's amount, account, name and category (what the user typed stays).
 */
export function prefillForPayment(
  option: PayableOption,
  draft: EntryDraft,
): EntryDraft {
  return {
    ...draft,
    type: 'expense',
    pays: option.occurrenceId,
    amount:
      draft.amount.trim() || !option.amount
        ? draft.amount
        : option.amount.toFixed(2),
    accountId: draft.accountId ?? option.accountId ?? undefined,
    merchant: draft.merchant || option.name,
    ...(option.categoryId && !draft.categoryPicked
      ? { categoryId: option.categoryId, categoryPicked: true }
      : {}),
  };
}

/** What saving an expense as a payment did. */
export type PaymentExpenseResult =
  /** Saved: the expense's id (null for a loan's, which the API makes itself). */
  | { kind: 'saved'; transactionId: string | null }
  /**
   * A personal loan's payment and an amount other than what it owes:
   * nothing was saved; open "Pagar a …" with this (the payment ticked).
   */
  | { kind: 'needsLenderDialog'; prefill: LenderDialogPrefill };

/**
 * Saves the expense as the payment of `option`: a personal loan's goes
 * through its lender's rules (the exact amount owed pays that payment;
 * any other amount comes back as `needsLenderDialog`); another loan's
 * records the loan payment with its movement; a recurring expense's
 * creates the expense and marks the payment paid with it.
 */
export async function payWithNewExpense(
  option: PayableOption,
  payload: CreateTransactionPayload,
  run: GqlRunner,
): Promise<PaymentExpenseResult> {
  if (option.debtId) {
    const lender = await loadDebtLender(option.debtId, run);
    if (lender) {
      const plan = lenderPaymentForExpense(
        lender.target,
        await loadLenderPaymentItems(lender.target, run),
        {
          debtId: option.debtId,
          dueDate: option.day,
          occurrenceId: option.occurrenceId,
        },
        {
          amount: payload.amount,
          accountId: payload.accountId,
          date: payload.txnDate,
          categoryId: payload.categoryId,
        },
      );
      if (plan.kind === 'needsLenderDialog') return plan;
      const { transactionId } = await recordLenderPayment(plan.input, run);
      return { kind: 'saved', transactionId };
    }
    await run(RECORD_DEBT_PAYMENT_MUTATION, {
      input: {
        debtId: option.debtId,
        accountId: payload.accountId,
        amount: payload.amount,
        date: payload.txnDate,
        ...(payload.categoryId && { categoryId: payload.categoryId }),
        occurrenceIds: [option.occurrenceId],
        surplus: 'balance',
      },
    });
    return { kind: 'saved', transactionId: null };
  }
  const data = await run<{ createTransaction: { id: string } }>(
    CREATE_TRANSACTION_MUTATION,
    { input: payload },
  );
  const transactionId = data.createTransaction.id;
  await payWithExpense(option.occurrenceId, transactionId, run);
  return { kind: 'saved', transactionId };
}

/** Thrown by `createPaymentExpense` when "Pagar a …" must open instead (`prefill`). */
export class NeedsLenderDialogError extends Error {
  constructor(readonly prefill: LenderDialogPrefill) {
    super('needsLenderDialog');
    this.name = 'NeedsLenderDialogError';
  }
}

/**
 * `payWithNewExpense` for callers that only want the expense's id (null for
 * a loan's). A personal loan's payment with another amount throws
 * `NeedsLenderDialogError` (nothing saved): prefer `payWithNewExpense`.
 */
export async function createPaymentExpense(
  option: PayableOption,
  payload: CreateTransactionPayload,
  run: GqlRunner,
): Promise<string | null> {
  const result = await payWithNewExpense(option, payload, run);
  if (result.kind === 'needsLenderDialog') {
    throw new NeedsLenderDialogError(result.prefill);
  }
  return result.transactionId;
}
