/**
 * A recurring expense's own page: its data, what was charged each month
 * over the last year (the movement's amount when it has one, else what was
 * expected) and its next payments. Shared by the web and the mobile app.
 */
import {
  addDays,
  dayKeyOf,
  monthOf,
  shortDate,
  shortMonthLabel,
  startOfDayIso,
  type DayKey,
} from '../finance/dates';
import { MASKED_AMOUNT, maskMoneyLabel, maskRowLabels } from '../finance/mask';
import { formatMoney } from '../finance/money';
import {
  ACCOUNT_FIELDS,
  type ApiAccount,
  type Connection,
} from '../finance/types';
import type { Localizer } from '../i18n/translator';
import {
  RECURRING_EXPENSE_FIELDS,
  type ApiRecurringCategory,
  type ApiRecurringExpense,
} from './types';
import { maskExpenseItem, toExpenseItem, type ExpenseItem } from './view';

/** How far back the monthly history goes. */
const HISTORY_MONTHS = 12;
const UPCOMING_SHOWN = 3;

export const RECURRING_DETAIL_QUERY = `query RecurringDetail($id: ID!, $from: DateTime) {
  recurringExpense(id: $id) { ${RECURRING_EXPENSE_FIELDS} }
  recurringExpenseOccurrences(recurringExpenseId: $id, from: $from) { id dueDate expectedAmount status transactionId chargedAmount }
  accounts(first: 100) { edges { node { ${ACCOUNT_FIELDS} } } }
  categories { id name parentId key kind icon }
}`;

export interface ApiDetailOccurrence {
  id: string;
  dueDate: string;
  expectedAmount: number;
  status: 'upcoming' | 'paid' | 'skipped' | 'missed';
  transactionId: string | null;
  chargedAmount: number | null;
}

export interface RecurringDetailResult {
  recurringExpense: ApiRecurringExpense;
  recurringExpenseOccurrences: ApiDetailOccurrence[];
  accounts: Connection<ApiAccount>;
  categories: ApiRecurringCategory[];
}

export function recurringDetailVariables(id: string, today: DayKey) {
  const { year, month } = monthOf(today);
  const start = new Date(Date.UTC(year, month - 1 - (HISTORY_MONTHS - 1), 1));
  return { id, from: startOfDayIso(start.toISOString().slice(0, 10)) };
}

export interface DetailMonth {
  /** 'YYYY-MM' */
  key: string;
  /** "nov" */
  label: string;
  amount: number;
  amountLabel: string;
  /** The movement's amount (true) or only what was expected (paid without one). */
  charged: boolean;
  /** 0–1 of the year's highest month. */
  share: number;
}

export interface RecurringDetailView {
  item: ExpenseItem;
  /** "Se cobra en USD: 7.99 USD" */
  originalLabel: string | null;
  months: DetailMonth[];
  /** What was charged in the year. */
  yearTotalLabel: string;
  /** The average of the months it was charged. */
  averageLabel: string | null;
  upcoming: { id: string; dateLabel: string; amountLabel: string }[];
}

export function buildRecurringDetail(
  data: RecurringDetailResult,
  today: DayKey,
  l: Localizer,
): RecurringDetailView {
  const { locale, t } = l;
  const expense = data.recurringExpense;
  const money = (n: number) => formatMoney(n, expense.currency, locale);
  const item = toExpenseItem(
    expense,
    {
      accountsById: new Map(
        data.accounts.edges.map((e) => [e.node.id, e.node]),
      ),
      categoriesById: new Map(data.categories.map((c) => [c.id, c])),
      today,
    },
    l,
  );

  // The last HISTORY_MONTHS months, oldest first, each with what it charged.
  const byMonth = new Map<string, { amount: number; charged: boolean }>();
  for (const o of data.recurringExpenseOccurrences) {
    if (o.status !== 'paid') continue;
    const key = dayKeyOf(o.dueDate).slice(0, 7);
    const amount = o.chargedAmount ?? o.expectedAmount;
    const current = byMonth.get(key) ?? { amount: 0, charged: false };
    byMonth.set(key, {
      amount: current.amount + amount,
      charged: current.charged || o.chargedAmount !== null,
    });
  }
  const { year, month } = monthOf(today);
  const keys = Array.from({ length: HISTORY_MONTHS }, (_, i) => {
    const d = new Date(Date.UTC(year, month - 1 - (HISTORY_MONTHS - 1 - i), 1));
    return d.toISOString().slice(0, 7);
  });
  const max = Math.max(0, ...keys.map((k) => byMonth.get(k)?.amount ?? 0));
  const months = keys.map((key): DetailMonth => {
    const found = byMonth.get(key);
    const amount = Math.round((found?.amount ?? 0) * 100) / 100;
    return {
      key,
      label: shortMonthLabel(monthOf(`${key}-01`), locale),
      amount,
      amountLabel: money(amount),
      charged: found?.charged ?? false,
      share: max > 0 ? amount / max : 0,
    };
  });
  const paidMonths = months.filter((m) => m.amount > 0);
  const total = paidMonths.reduce((sum, m) => sum + m.amount, 0);

  const upcoming = data.recurringExpenseOccurrences
    .filter(
      (o) =>
        (o.status === 'upcoming' || o.status === 'missed') &&
        dayKeyOf(o.dueDate) >= addDays(today, -31),
    )
    .sort((a, b) => a.dueDate.localeCompare(b.dueDate))
    .slice(0, UPCOMING_SHOWN)
    .map((o) => ({
      id: o.id,
      dateLabel: shortDate(dayKeyOf(o.dueDate), locale),
      amountLabel: money(o.expectedAmount),
    }));

  return {
    item,
    originalLabel:
      expense.originalAmount != null && expense.originalCurrency
        ? t('payments.detail.original', {
            amount: formatMoney(
              expense.originalAmount,
              expense.originalCurrency,
              locale,
            ),
          })
        : null,
    months,
    yearTotalLabel: money(Math.round(total * 100) / 100),
    averageLabel:
      paidMonths.length > 0
        ? money(Math.round((total / paidMonths.length) * 100) / 100)
        : null,
    upcoming,
  };
}

/**
 * The detail with every amount hidden; the months keep their labels but
 * lose their height (the chart draws them all flat).
 */
export function maskRecurringDetail(
  view: RecurringDetailView,
): RecurringDetailView {
  return {
    ...view,
    item: maskExpenseItem(view.item),
    originalLabel: maskMoneyLabel(view.originalLabel),
    months: view.months.map((month) => ({
      ...month,
      amountLabel: MASKED_AMOUNT,
      share: 0,
    })),
    yearTotalLabel: MASKED_AMOUNT,
    averageLabel: view.averageLabel ? MASKED_AMOUNT : null,
    upcoming: view.upcoming.map(maskRowLabels),
  };
}
