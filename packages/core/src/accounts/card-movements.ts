/**
 * A credit card's "Movimientos" tab: its movements of one billing cycle
 * (de corte a corte) or one calendar month, by day, with what was spent
 * and paid in that range. Loaded on the client when a period or month is
 * picked. Shared by the web and the mobile app.
 */
import { maskLabelsDeep } from '../finance/mask-deep';
import { CATEGORIZE_FIELDS } from '../categorize/types';
import {
  dayKeyOf,
  endOfDayIso,
  firstDayOf,
  lastDayOf,
  monthLabel,
  monthOf,
  shiftMonth,
  startOfDayIso,
  type DayKey,
  type MonthRef,
} from '../finance/dates';
import { indexCategories } from '../finance/categories';
import { formatMoney, roundCents } from '../finance/money';
import { direction, groupByDay, type TransactionGroup } from '../finance/transactions';
import {
  CATEGORY_FIELDS,
  type ApiCategory,
  type Connection,
} from '../finance/types';
import type { CategorizeTransaction } from '../categorize/types';
import type { ApiTransaction } from '../finance/types';
import type { Localizer } from '../i18n/translator';
import { toHistoryRow, type HistoryRow } from '../history/view';
import {
  addDays,
  dueDateAfter,
  type CardTerms,
} from '@finnit/rules/credit-card-cycle';
import { appliedEffect, effectOf, notCounted } from '@finnit/rules/balance-effect';

/** More than a card has in a month, in practice. */
export const CARD_MOVEMENTS_PAGE = 200;

export const CARD_MOVEMENTS_QUERY = `query CardMovements($accountId: String!, $from: DateTime!, $to: DateTime!, $first: Int!) {
  transactions(first: $first, filters: { accountId: $accountId, startDate: $from, endDate: $to }) {
    totalCount
    edges { node { ${CATEGORIZE_FIELDS} } }
  }
  categories(includeHidden: true) { ${CATEGORY_FIELDS} }
}`;

export interface CardMovementsResult {
  transactions: Connection<CategorizeTransaction> & { totalCount: number };
  categories: ApiCategory[];
}

export type CardMovementsMode = 'period' | 'month';

/** A day range to show: a cycle or a month. */
export interface CardRange {
  from: DayKey;
  to: DayKey;
}

export function cardMovementsVariables(accountId: string, range: CardRange) {
  return {
    accountId,
    from: startOfDayIso(range.from),
    to: endOfDayIso(range.to),
    first: CARD_MOVEMENTS_PAGE,
  };
}

/** A cycle's range: the day after the previous cut-off to its cut-off. */
export function periodRange(period: {
  periodStart: string;
  statementDate: string;
}): CardRange {
  return {
    from: dayKeyOf(period.periodStart),
    to: dayKeyOf(period.statementDate),
  };
}

export interface MonthChoice {
  key: string;
  label: string;
  range: CardRange;
}

/** This month and the `count − 1` before it, newest first. */
export function monthChoices(
  today: DayKey,
  count: number,
  { locale }: Pick<Localizer, 'locale'>,
): MonthChoice[] {
  const current = monthOf(today);
  return Array.from({ length: count }, (_, i) => {
    const month: MonthRef = shiftMonth(current, -i);
    return {
      key: `${month.year}-${String(month.month).padStart(2, '0')}`,
      label: monthLabel(month, locale),
      range: { from: firstDayOf(month), to: lastDayOf(month) },
    };
  });
}

export interface CardMovementsView {
  groups: TransactionGroup<HistoryRow>[];
  count: number;
  /** Charges counted in the range (expenses). */
  spent: string;
  /** Money in (payments, refunds). */
  paidIn: string;
  /** More than one page: the rest are in the history. */
  truncated: boolean;
  historyHref: string;
}

export function buildCardMovements(
  data: CardMovementsResult,
  {
    accountId,
    range,
    today,
  }: { accountId: string; range: CardRange; today: DayKey },
  l: Localizer,
): CardMovementsView {
  const categories = indexCategories(data.categories);
  const rows = data.transactions.edges.map((e) =>
    toHistoryRow(e.node, categories, l),
  );
  const currency = rows[0]?.currency ?? 'MXN';
  let spent = 0;
  let paidIn = 0;
  for (const row of rows) {
    if (row.status === 'cancelled' || row.status === 'pending') continue;
    if (row.variant === 'expense') spent += row.value;
    else if (row.variant === 'income') paidIn += row.value;
  }
  const params = new URLSearchParams({
    account: accountId,
    from: range.from,
    to: range.to,
  });
  return {
    groups: groupByDay(rows, today, l.locale),
    count: data.transactions.totalCount,
    spent: formatMoney(roundCents(spent), currency, l.locale),
    paidIn: formatMoney(roundCents(paidIn), currency, l.locale),
    truncated: data.transactions.totalCount > rows.length,
    historyHref: `/history?${params.toString()}`,
  };
}

// ---------------------------------------------------------------------------
// One billing cycle's movements, as its numbers count them.
//
// A cycle's "Pagado" is what was paid between its cut-off and its due date
// (`creditsIn` in @finnit/rules/credit-card-cycle), so a payment made after
// a cut-off belongs to the cycle it pays, not to the one its date falls in.
// The list follows the same rule: charges by date; payments and refunds by
// date only when they don't pay the cycle before; and, once the cycle is
// closed, "Pagos a este periodo" with what paid it.

export const CARD_PERIOD_MOVEMENTS_QUERY = `query CardPeriodMovements($accountId: String!, $from: DateTime!, $to: DateTime!, $first: Int!) {
  transactions(first: $first, filters: { accountId: $accountId, startDate: $from, endDate: $to }) {
    totalCount
    edges { node { ${CATEGORIZE_FIELDS} bankDifference installmentsReversalOf { debtId } } }
  }
  categories(includeHidden: true) { ${CATEGORY_FIELDS} }
}`;

export interface CardPeriodMovementsResult {
  transactions: Connection<
    CategorizeTransaction & {
      bankDifference?: boolean | null;
      installmentsReversalOf?: { debtId: string } | null;
    }
  > & {
    totalCount: number;
  };
  categories: ApiCategory[];
}

/** The days one cycle's list looks at. */
export interface PeriodWindow {
  periodStart: DayKey;
  statementDate: DayKey;
  paymentDueDate: DayKey;
  /** Still running: nothing pays it yet. */
  open: boolean;
  /** The cycle before's due date: credits up to it pay that cycle. */
  previousDue: DayKey | null;
}

/** A cycle's window; the cycle before's due date comes from the card's terms. */
export function periodWindow(
  period: {
    periodStart: string;
    statementDate: string;
    paymentDueDate: string;
    status: string;
  },
  terms: Partial<CardTerms> | null,
): PeriodWindow {
  const periodStart = dayKeyOf(period.periodStart);
  return {
    periodStart,
    statementDate: dayKeyOf(period.statementDate),
    paymentDueDate: dayKeyOf(period.paymentDueDate),
    open: period.status === 'open',
    previousDue:
      terms?.statementDay && terms.paymentDueDay
        ? dueDateAfter(addDays(periodStart, -1), {
            statementDay: terms.statementDay,
            paymentDueDay: terms.paymentDueDay,
          })
        : null,
  };
}

/** What to load: the cycle and, once closed, up to its due date. */
export function periodMovementsVariables(accountId: string, window: PeriodWindow) {
  const to =
    !window.open && window.paymentDueDate > window.statementDate
      ? window.paymentDueDate
      : window.statementDate;
  return cardMovementsVariables(accountId, { from: window.periodStart, to });
}

type PeriodMovement = {
  txnDate: string;
  type: string;
  amount: number;
  balanceEffect?: number | null;
  isPending?: boolean | null;
  cancelledAt?: string | null;
  bankDifference?: boolean | null;
  /** The bank's credit that moved a purchase to installments: not a payment. */
  installmentsReversalOf?: { debtId: string } | null;
};

/**
 * A credit that pays a cycle (the rule of `creditsIn`): money in, counted,
 * not "Diferencia con el banco" nor a purchase's move to installments.
 */
function paysACycle(tx: PeriodMovement): boolean {
  const effect = appliedEffect(
    effectOf({
      type: tx.type as Parameters<typeof effectOf>[0]['type'],
      amount: tx.amount,
      balanceEffect: tx.balanceEffect,
    }),
    notCounted(tx),
  );
  return effect > 0 && !tx.bankDifference && !tx.installmentsReversalOf;
}

/**
 * Splits a cycle's movements: `listed` (its charges, and the credits that
 * don't pay the cycle before) and `payments` (closed cycles: the credits
 * between its cut-off and its due date, what "Pagado" adds up).
 */
export function splitPeriodMovements<T extends PeriodMovement>(
  rows: ReadonlyArray<T>,
  window: PeriodWindow,
): { listed: T[]; payments: T[] } {
  const listed: T[] = [];
  const payments: T[] = [];
  for (const tx of rows) {
    const day = dayKeyOf(tx.txnDate);
    const credit = paysACycle(tx);
    if (credit && !window.open && day > window.statementDate && day <= window.paymentDueDate) {
      payments.push(tx);
    } else if (day >= window.periodStart && day <= window.statementDate) {
      // Paid after the cycle before's cut-off, up to its due date: it pays that one.
      if (credit && window.previousDue && day <= window.previousDue) continue;
      listed.push(tx);
    }
  }
  return { listed, payments };
}

export interface CardPeriodMovementsView extends CardMovementsView {
  /**
   * "Gastos" (the cycle's first tab): only its charges, by day (see
   * `periodTabs`); `spent` is their total.
   */
  charges: TransactionGroup<HistoryRow>[];
  chargesCount: number;
  /**
   * "Pagos al periodo", by day: what paid it (closed cycles) and the
   * cycle's other credits (refunds, adjustments, advances; see `periodTabs`).
   */
  payments: TransactionGroup<HistoryRow>[];
  /** What paid it ("Pagado"): the payments only, not the other credits. */
  paymentsTotal: string;
  paymentsCount: number;
  /** Other credits listed with the payments (they add nothing to "Pagado"). */
  otherCreditsCount: number;
}

export function buildCardPeriodMovements(
  data: CardPeriodMovementsResult,
  { accountId, window, today }: { accountId: string; window: PeriodWindow; today: DayKey },
  l: Localizer,
): CardPeriodMovementsView {
  const categories = indexCategories(data.categories);
  const { listed, payments } = splitPeriodMovements(
    data.transactions.edges.map((e) => e.node),
    window,
  );
  const tabs = periodTabs({ listed, payments });
  const toRow = (tx: (typeof listed)[number]) => toHistoryRow(tx, categories, l);
  const listedRows = listed.map(toRow);
  const paymentRows = payments.map(toRow);
  const chargeRows = tabs.charges.map(toRow);
  const creditRows = tabs.credits.map(toRow);
  const currency = listedRows[0]?.currency ?? paymentRows[0]?.currency ?? 'MXN';
  let spent = 0;
  let paidIn = 0;
  for (const row of listedRows) {
    if (row.status === 'cancelled' || row.status === 'pending') continue;
    if (row.variant === 'expense') spent += row.value;
    else if (row.variant === 'income') paidIn += row.value;
  }
  const paymentsTotal = roundCents(paymentRows.reduce((sum, row) => sum + row.value, 0));
  const params = new URLSearchParams({
    account: accountId,
    from: window.periodStart,
    to: window.statementDate,
  });
  return {
    groups: groupByDay(listedRows, today, l.locale),
    count: listedRows.length + paymentRows.length,
    spent: formatMoney(roundCents(spent), currency, l.locale),
    paidIn: formatMoney(roundCents(paidIn + paymentsTotal), currency, l.locale),
    truncated: data.transactions.totalCount > data.transactions.edges.length,
    historyHref: `/history?${params.toString()}`,
    charges: groupByDay(chargeRows, today, l.locale),
    chargesCount: chargeRows.length,
    payments: groupByDay(creditRows, today, l.locale),
    paymentsTotal: formatMoney(paymentsTotal, currency, l.locale),
    paymentsCount: paymentRows.length,
    otherCreditsCount: creditRows.length - paymentRows.length,
  };
}

/**
 * Which of a cycle's tabs lists each of its movements (only the lists: no
 * figure changes). "Gastos" (`charges`): the listed movements that take
 * from the card, by their effect on the balance (the rows' "expense"
 * variant). "Pagos al periodo" (`credits`): what pays it (`payments`, see
 * `splitPeriodMovements`) and every other listed movement: refunds, bank
 * adjustments ("Diferencia con el banco"), advances made during the cycle
 * and anything of unknown direction. Every movement of `split` lands in
 * exactly one.
 */
export function periodTabs<T extends PeriodMovement>(split: {
  listed: ReadonlyArray<T>;
  payments: ReadonlyArray<T>;
}): { charges: T[]; credits: T[] } {
  const charges: T[] = [];
  const credits: T[] = [...split.payments];
  for (const tx of split.listed) {
    if (direction(tx as unknown as ApiTransaction) === 'out') charges.push(tx);
    else credits.push(tx);
  }
  return { charges, credits };
}

/** "Ocultar montos": a cycle's tabs with their totals and rows masked. */
export function maskCardPeriodMovements(
  view: CardPeriodMovementsView,
): CardPeriodMovementsView {
  return maskLabelsDeep(view);
}
