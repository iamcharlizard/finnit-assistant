import type { RecurringCalendarEvent } from '../ui/recurring-calendar';

import {
  accountLabel,
  dayInMonth,
  summarizeBalances,
} from '../finance/accounts';
import { ICON_COLORS } from '../finance/categories';
import {
  dayKeyOf,
  monthOf,
  parseDayKey,
  relativeDayLabel,
  shortDate,
  type DayKey,
} from '../finance/dates';
import {
  DEFAULT_CURRENCY,
  formatMoney,
  percentOf,
  roundCents,
} from '../finance/money';
import { MASKED_AMOUNT, maskMoneyLabel, maskRowLabels } from '../finance/mask';
import { recurringKindIcon } from '../finance/payments';
import type { ApiAccount, RecurringKind } from '../finance/types';
import type { Localizer, Translate } from '../i18n/translator';
import {
  daysOf,
  inRange,
  periodLabel,
  calendarHref,
  shiftDate,
  visibleRange,
  type DayRange,
  type RecurringView,
} from './range';
import type {
  ApiRecurringCategory,
  ApiRecurringExpense,
  ApiRecurringPayment,
  PaymentAction,
  RecurringFrequency,
  RecurringTrackingMode,
} from './types';

export type PaymentStatus =
  | 'upcoming'
  | 'paid'
  | 'skipped'
  | 'missed'
  | 'reminder';

/**
 * "Conciliación pendiente": a payment whose expense isn't settled yet.
 * `unlinked`: marked paid without an expense; `toConfirm`: a bank charge
 * may be it (the user confirms or dismisses); `toRecord`: due on an
 * account that doesn't update on its own, already past and without one.
 */
export type ReconcileState = 'unlinked' | 'toConfirm' | 'toRecord';

/** The bank charge a payment may be, as the list shows it. */
export interface PaymentMatchItem {
  id: string;
  version: number | null;
  transactionId: string;
  /** "SPOTIFY P2D3 · 9 dic · $318.40" */
  label: string;
  /** Why it is asked: another currency, or a different amount. */
  reason: 'amount' | 'currency';
}

/** One due payment as the side panel and the calendar show it. */
export interface PaymentItem {
  key: string;
  occurrenceId: string | null;
  expenseId: string;
  name: string;
  kind: RecurringKind;
  trackingMode: RecurringTrackingMode;
  day: DayKey;
  /** "Mañana · 14 oct" */
  dateLabel: string;
  amount: number;
  currency: string;
  amountLabel: string;
  accountLabel: string | null;
  status: PaymentStatus;
  /** Still `upcoming` but its due date already passed. */
  overdue: boolean;
  /** Still to pay: upcoming, overdue, missed or a reminder. */
  open: boolean;
  /** Marked paid by hand, without the expense that paid it (not loans'). */
  paidWithoutExpense: boolean;
  reconcile: ReconcileState | null;
  match: PaymentMatchItem | null;
  /** Set for a loan's payment. */
  debtId: string | null;
  /** A loan's payment paid in part: "Pagado $300.00 de $1,000.00"; else null. */
  paidLabel: string | null;
  /** Paid share of a loan's payment, 0–1 (a bar when `paidLabel` is set). */
  progress: number;
  accountId: string | null;
  categoryId: string | null;
  actions: PaymentAction[];
}

export interface CardDateItem {
  id: string;
  day: DayKey;
  label: string;
  kind: 'statement' | 'payment';
}

export interface ExpenseItem {
  id: string;
  name: string;
  kind: RecurringKind;
  active: boolean;
  trackingMode: RecurringTrackingMode;
  frequencyLabel: string;
  amountLabel: string;
  /** "≈ $219.00 al mes" */
  monthlyLabel: string;
  monthlyCost: number;
  currency: string;
  nextDueLabel: string | null;
  accountLabel: string | null;
  categoryLabel: string | null;
  installments: { paid: number; total: number; percent: number } | null;
  expense: ApiRecurringExpense;
}

export interface RecurringData {
  payments: ApiRecurringPayment[];
  expenses: ApiRecurringExpense[];
  accounts: ApiAccount[];
  categories: ApiRecurringCategory[];
  monthlyTotals: { currency: string; monthlyCost: number }[];
  /** Accounts a bank connection updates; absent: unknown (no "Por registrar"). */
  syncedAccountIds?: ReadonlySet<string>;
}

export interface RecurringScreenView {
  view: RecurringView;
  date: DayKey;
  today: DayKey;
  range: DayRange;
  periodLabel: string;
  prevHref: string;
  nextHref: string;
  todayHref: string;
  events: RecurringCalendarEvent[];
  payments: PaymentItem[];
  cardDates: CardDateItem[];
  totals: {
    toPay: string;
    toPayCount: number;
    paid: string;
    paidCount: number;
    fixedMonthly: string;
    activeCount: number;
  };
  expenses: ExpenseItem[];
  accounts: ApiAccount[];
  categories: ApiRecurringCategory[];
  currency: string;
}

/**
 * The calendar status of a payment. An upcoming payment whose day already
 * passed shows as overdue ("Vencido") even before the API marks it missed
 * (it never does for automatic ones: they wait for the bank or statement).
 */
export function paymentStatus(
  payment: Pick<ApiRecurringPayment, 'status' | 'dueDate'>,
  today: DayKey,
): { status: PaymentStatus; overdue: boolean } {
  if (payment.status === null) return { status: 'reminder', overdue: false };
  if (payment.status === 'upcoming' && dayKeyOf(payment.dueDate) < today) {
    return { status: 'missed', overdue: true };
  }
  return { status: payment.status, overdue: false };
}

/** What can be done with a payment: reminders have no payment state. */
export function paymentActions(
  occurrenceId: string | null,
  status: PaymentStatus,
  paidWithoutExpense = false,
  reconcile: ReconcileState | null = null,
): PaymentAction[] {
  if (!occurrenceId || status === 'reminder') return [];
  if (reconcile === 'toConfirm') return ['confirm', 'dismiss'];
  if (paidWithoutExpense) return ['link', 'reopen'];
  if (status === 'paid' || status === 'skipped') return ['reopen'];
  return ['pay', 'skip'];
}

export function kindColor(kind: RecurringKind): string {
  return ICON_COLORS[recurringKindIcon(kind)];
}

/** Which "Conciliación pendiente" case a payment is in, if any. */
export function reconcileState(
  payment: Pick<ApiRecurringPayment, 'transactionId' | 'matchSuggestion'> & {
    recurringExpense: Pick<ApiRecurringExpense, 'accountId' | 'debtId'>;
  },
  status: PaymentStatus,
  syncedAccountIds?: ReadonlySet<string>,
): ReconcileState | null {
  if (status === 'reminder' || status === 'skipped') return null;
  if (payment.transactionId) return null;
  if (payment.matchSuggestion) return 'toConfirm';
  if (status === 'paid')
    return payment.recurringExpense.debtId ? null : 'unlinked';
  if (status === 'missed' && syncedAccountIds) {
    const accountId = payment.recurringExpense.accountId;
    if (!accountId || !syncedAccountIds.has(accountId)) return 'toRecord';
  }
  return null;
}

export function toPaymentItem(
  payment: ApiRecurringPayment,
  accountsById: ReadonlyMap<string, ApiAccount>,
  today: DayKey,
  { locale, t }: Localizer,
  syncedAccountIds?: ReadonlySet<string>,
): PaymentItem {
  const expense = payment.recurringExpense;
  const day = dayKeyOf(payment.dueDate);
  const { status, overdue } = paymentStatus(payment, today);
  const paidWithoutExpense =
    status === 'paid' && !payment.transactionId && !expense.debtId;
  const reconcile = reconcileState(payment, status, syncedAccountIds);
  const suggestion =
    reconcile === 'toConfirm' ? payment.matchSuggestion! : null;
  const amount = formatMoney(payment.expectedAmount, expense.currency, locale);
  const paid = payment.paidAmount ?? 0;
  const partlyPaid =
    paid > 0 &&
    paid < payment.expectedAmount &&
    status !== 'paid' &&
    status !== 'skipped';
  const account = expense.accountId
    ? accountsById.get(expense.accountId)
    : undefined;
  return {
    key: payment.occurrenceId ?? `${expense.id}:${day}`,
    occurrenceId: payment.occurrenceId,
    expenseId: expense.id,
    name: expense.name,
    kind: expense.kind,
    trackingMode: expense.trackingMode,
    day,
    dateLabel: t('finance.payment.when', {
      relative: relativeDayLabel(day, today, locale),
      date: shortDate(day, locale),
    }),
    amount: payment.expectedAmount,
    currency: expense.currency,
    amountLabel: expense.isVariableAmount
      ? t('finance.payment.approx', { amount })
      : amount,
    accountLabel: account ? accountLabel(account) : null,
    status,
    overdue,
    open: status !== 'paid' && status !== 'skipped',
    paidWithoutExpense,
    reconcile,
    match: suggestion
      ? {
          id: suggestion.id,
          version: suggestion.version ?? null,
          transactionId: suggestion.transactionId,
          label: [
            suggestion.description,
            shortDate(dayKeyOf(suggestion.date), locale),
            formatMoney(suggestion.amount, suggestion.currency, locale),
          ].join(' · '),
          reason: suggestion.reason === 'currency' ? 'currency' : 'amount',
        }
      : null,
    debtId: expense.debtId ?? null,
    paidLabel: partlyPaid
      ? t('debts.lenderPayment.paidOf', {
          paid: formatMoney(paid, expense.currency, locale),
          amount,
        })
      : null,
    progress:
      payment.expectedAmount > 0
        ? Math.min(1, Math.max(0, paid / payment.expectedAmount))
        : 0,
    accountId: expense.accountId ?? null,
    categoryId: expense.categoryId ?? null,
    actions: paymentActions(
      payment.occurrenceId,
      status,
      paidWithoutExpense,
      reconcile,
    ),
  };
}

export function toCalendarEvent(item: PaymentItem): RecurringCalendarEvent {
  return {
    id: item.key,
    date: item.day,
    title: item.name,
    amountLabel: item.amountLabel,
    status: item.status,
    color: kindColor(item.kind),
  };
}

/** "Mensual", "Cada 2 semanas", "Quincenal"… */
export function frequencyLabel(
  frequency: RecurringFrequency,
  interval: number,
  t: Translate,
): string {
  return interval > 1
    ? t(`recurring.frequencyEvery.${frequency}`, { interval })
    : t(`recurring.frequencyShort.${frequency}`);
}

export function toExpenseItem(
  expense: ApiRecurringExpense,
  {
    accountsById,
    categoriesById,
    today,
  }: {
    accountsById: ReadonlyMap<string, ApiAccount>;
    categoriesById: ReadonlyMap<string, ApiRecurringCategory>;
    today: DayKey;
  },
  { locale, t }: Localizer,
): ExpenseItem {
  const money = (n: number) => formatMoney(n, expense.currency, locale);
  const amount = money(expense.amount);
  const account = expense.accountId
    ? accountsById.get(expense.accountId)
    : undefined;
  const category = expense.categoryId
    ? categoriesById.get(expense.categoryId)
    : undefined;
  const next =
    expense.active && expense.nextDueDate
      ? dayKeyOf(expense.nextDueDate)
      : null;
  const total = expense.installmentsTotal;
  return {
    id: expense.id,
    name: expense.name,
    kind: expense.kind,
    active: expense.active,
    trackingMode: expense.trackingMode,
    frequencyLabel: frequencyLabel(expense.frequency, expense.interval, t),
    amountLabel: expense.isVariableAmount
      ? t('finance.payment.approx', { amount })
      : amount,
    monthlyLabel: t('recurring.list.perMonth', {
      amount: money(expense.monthlyCost),
    }),
    monthlyCost: expense.monthlyCost,
    currency: expense.currency,
    nextDueLabel: next
      ? t('recurring.list.next', {
          when: t('finance.payment.when', {
            relative: relativeDayLabel(next, today, locale),
            date: shortDate(next, locale),
          }),
        })
      : null,
    accountLabel: account ? accountLabel(account) : null,
    categoryLabel: category?.name ?? null,
    installments:
      expense.kind === 'installment' && total
        ? {
            paid: expense.installmentsPaid,
            total,
            percent: percentOf(expense.installmentsPaid, total),
          }
        : null,
    expense,
  };
}

/** Credit card cut-off and payment-due days that fall in the range. */
export function cardDatesIn(
  accounts: ReadonlyArray<ApiAccount>,
  range: DayRange,
  t: Translate,
): CardDateItem[] {
  const items: CardDateItem[] = [];
  for (const day of daysOf(range)) {
    const { day: dayOfMonth } = parseDayKey(day);
    const month = monthOf(day);
    for (const account of accounts) {
      const terms = account.type === 'credit' ? account.creditCardTerms : null;
      if (!terms || account.archived) continue;
      const name = accountLabel(account);
      if (dayInMonth(month, terms.statementDay) === dayOfMonth) {
        items.push({
          id: `${account.id}:statement:${day}`,
          day,
          label: t('recurring.cardDates.statement', { name }),
          kind: 'statement',
        });
      }
      if (dayInMonth(month, terms.paymentDueDay) === dayOfMonth) {
        items.push({
          id: `${account.id}:payment:${day}`,
          day,
          label: t('recurring.cardDates.paymentDue', { name }),
          kind: 'payment',
        });
      }
    }
  }
  return items;
}

/** Expenses by name, active first. */
function sortExpenses(a: ExpenseItem, b: ExpenseItem, locale: string) {
  return (
    Number(b.active) - Number(a.active) || a.name.localeCompare(b.name, locale)
  );
}

export function buildRecurringView(
  data: RecurringData,
  { view, date, today }: { view: RecurringView; date: DayKey; today: DayKey },
  l: Localizer,
): RecurringScreenView {
  const { locale, t } = l;
  const range = visibleRange(view, date);
  const accountsById = new Map(data.accounts.map((a) => [a.id, a]));
  const categoriesById = new Map(data.categories.map((c) => [c.id, c]));
  const currency =
    data.monthlyTotals.find((x) => x.currency === DEFAULT_CURRENCY)?.currency ??
    summarizeBalances(data.accounts)[0]?.currency ??
    data.monthlyTotals[0]?.currency ??
    DEFAULT_CURRENCY;

  const payments = data.payments
    .map((p) => toPaymentItem(p, accountsById, today, l, data.syncedAccountIds))
    .filter((p) => inRange(p.day, range))
    .sort(
      (a, b) =>
        a.day.localeCompare(b.day) || a.name.localeCompare(b.name, locale),
    );

  const sum = (items: PaymentItem[]) =>
    roundCents(
      items
        .filter((p) => p.currency === currency)
        .reduce((total, p) => total + p.amount, 0),
    );
  const open = payments.filter((p) => p.open);
  const paid = payments.filter((p) => p.status === 'paid');
  const fixed =
    data.monthlyTotals.find((x) => x.currency === currency)?.monthlyCost ?? 0;

  const expenses = data.expenses
    .map((e) => toExpenseItem(e, { accountsById, categoriesById, today }, l))
    .sort((a, b) => sortExpenses(a, b, locale));

  return {
    view,
    date,
    today,
    range,
    periodLabel: periodLabel(view, date, today, locale),
    prevHref: calendarHref({ view, date: shiftDate(view, date, -1) }),
    nextHref: calendarHref({ view, date: shiftDate(view, date, 1) }),
    todayHref: calendarHref({ view, date: today }),
    events: payments.map(toCalendarEvent),
    payments,
    cardDates: cardDatesIn(data.accounts, range, t),
    totals: {
      toPay: formatMoney(sum(open), currency, locale),
      toPayCount: open.length,
      paid: formatMoney(sum(paid), currency, locale),
      paidCount: paid.length,
      fixedMonthly: formatMoney(fixed, currency, locale),
      activeCount: expenses.filter((e) => e.active).length,
    },
    expenses,
    accounts: data.accounts.filter((a) => !a.archived),
    categories: data.categories,
    currency,
  };
}

/** A payment with its amounts hidden ("ocultar montos"); its bar stays. */
export function maskPaymentItem(item: PaymentItem): PaymentItem {
  return {
    ...maskRowLabels(item),
    match: item.match ? maskRowLabels(item.match) : null,
  };
}

/** An expense with its amounts hidden; the row it came from stays whole. */
export function maskExpenseItem(item: ExpenseItem): ExpenseItem {
  return maskRowLabels(item);
}

/**
 * The payments screen with every amount hidden: the calendar's events, the
 * payments, the recurring expenses and the totals show MASKED_AMOUNT.
 */
export function maskRecurringView(
  view: RecurringScreenView,
): RecurringScreenView {
  return {
    ...view,
    events: view.events.map((event) => ({
      ...event,
      amountLabel: maskMoneyLabel(event.amountLabel),
    })),
    payments: view.payments.map(maskPaymentItem),
    totals: {
      ...view.totals,
      toPay: MASKED_AMOUNT,
      paid: MASKED_AMOUNT,
      fixedMonthly: MASKED_AMOUNT,
    },
    expenses: view.expenses.map(maskExpenseItem),
  };
}
