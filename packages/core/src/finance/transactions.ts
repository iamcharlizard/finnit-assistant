import { maskLabelsDeep } from './mask-deep';
import type { Locale } from '../i18n/locales';
import type { Localizer, Translate } from '../i18n/translator';

import {
  categoryIconKey,
  categoryLabel,
  type CategoryIndex,
  type IconKey,
} from './categories';
import { accountLabel } from './accounts';
import { dayHeading, dayKeyOf, shortDate, timeOf, type DayKey } from './dates';
import { formatMoney } from './money';
import type { ApiTransaction, PaymentLinkKind } from './types';

/** A transaction row, ready to render (plain data, safe to send to the client). */
export interface TransactionRow {
  id: string;
  title: string;
  /** "Supermercado" */
  category: string;
  /** Account, plus the day when the row is shown outside a day group and
   * the time when the API has one: "BBVA Débito · 12 oct". */
  time: string;
  /** Signed: "-$80.00", "+$1,200.00"; adjustments have no sign. */
  amount: string;
  variant: 'income' | 'expense' | 'neutral';
  /**
   * pending: not counted yet; inProcess: counted, the bank hasn't applied
   * it; cancelled: the bank cancelled it, it counts nowhere.
   */
  status: MovementStatus;
  iconKey: IconKey;
  day: DayKey;
  /** Private alias: show a lock next to the title. */
  isPrivate: boolean;
  /** What it pays (a chip on the card): recurring, loan or installments. */
  link: PaymentLinkKind | null;
}

export type MovementStatus =
  | 'completed'
  | 'pending'
  | 'inProcess'
  | 'cancelled';

/** A movement's state: cancelled wins, then pending, then "en proceso". */
export function movementStatus(
  tx: Pick<ApiTransaction, 'isPending' | 'inProcess' | 'cancelledAt'>,
): MovementStatus {
  return tx.cancelledAt
    ? 'cancelled'
    : tx.isPending
      ? 'pending'
      : tx.inProcess
        ? 'inProcess'
        : 'completed';
}

/** Whether it adds up anywhere (balance, totals): not pending nor cancelled. */
export function countsInTotals(
  tx: Pick<ApiTransaction, 'isPending' | 'cancelledAt'>,
): boolean {
  return !tx.isPending && !tx.cancelledAt;
}

/**
 * Whether "Marcar como cancelado" applies: an expense or income on a credit
 * card that isn't cancelled yet (transfers and loans are checked apart).
 */
export function canCancelMovement(
  tx: Pick<ApiTransaction, 'type' | 'cancelledAt'> & {
    account?: { type?: string | null } | null;
  },
): boolean {
  return (
    (tx.type === 'expense' || tx.type === 'income') &&
    !tx.cancelledAt &&
    tx.account?.type === 'credit'
  );
}

export interface TransactionGroup<R extends TransactionRow = TransactionRow> {
  day: DayKey;
  heading: string;
  rows: R[];
}

/**
 * Money in or out of the account, from the movement's recorded effect on
 * the balance. Without one (older data): income in, expense out, transfers
 * by their side (the API marks the outgoing one in its description), and
 * adjustments unknown unless negative.
 */
export function direction(tx: ApiTransaction): 'in' | 'out' | 'unknown' {
  // The recorded effect on the balance says it for every kind.
  if (typeof tx.balanceEffect === 'number' && tx.balanceEffect !== 0)
    return tx.balanceEffect > 0 ? 'in' : 'out';
  if (tx.type === 'income') return 'in';
  if (tx.type === 'expense') return 'out';
  // Balance updates are signed: negative took money out.
  if (tx.type === 'adjustment' && tx.amount < 0) return 'out';
  if (tx.type === 'transfer') {
    if (tx.transferDirection) return tx.transferDirection;
    // Transfers created before the API exposed the side carry it as a suffix.
    if (/\(outgoing\)$/i.test(tx.description ?? '')) return 'out';
    if (/\(incoming\)$/i.test(tx.description ?? '')) return 'in';
  }
  return 'unknown';
}

// The API marks each side of a transfer in its description.
const TRANSFER_SIDE = / \((?:outgoing|incoming)\)$/i;

/** The user renamed it (alias rule or one-off): its name wins over every rule below. */
export function isAliased(tx: ApiTransaction): boolean {
  return Boolean(tx.aliasId || tx.hasOwnAlias || tx.isPrivate);
}

export function transactionTitle(tx: ApiTransaction, t: Translate): string {
  const alias = isAliased(tx) ? tx.displayName?.trim() : '';
  if (alias) return alias;
  const text = (tx.merchantName || tx.description || tx.displayName || '')
    .replace(TRANSFER_SIDE, '')
    .trim();
  if (tx.type === 'transfer') {
    const to = /^Transfer to (.+?)(?: \((?:outgoing|incoming)\))?$/i.exec(
      tx.description ?? '',
    );
    if (to) return t('finance.transferTo', { name: to[1]! });
  }
  if (/^Initial balance$/i.test(text)) return t('finance.initialBalance');
  if (text) return text;
  return tx.type === 'income'
    ? t('finance.fallbackTitle.income')
    : tx.type === 'expense'
      ? t('finance.fallbackTitle.expense')
      : t('finance.fallbackTitle.other');
}

function categoryText(tx: ApiTransaction, t: Translate): string {
  if (tx.type === 'transfer') return t('finance.transfer');
  if (tx.type === 'adjustment') return t('finance.adjustment');
  return categoryLabel(tx.category?.name, t);
}

export function toTransactionRow(
  tx: ApiTransaction,
  categories: CategoryIndex,
  { locale, t }: Localizer,
  { withDate = false }: { withDate?: boolean } = {},
): TransactionRow {
  const day = dayKeyOf(tx.txnDate);
  const time = timeOf(tx.txnDate);
  const dir = direction(tx);
  const sign = dir === 'unknown' ? 'never' : 'always';
  const signed = dir === 'out' ? -Math.abs(tx.amount) : Math.abs(tx.amount);

  return {
    id: tx.id,
    title: transactionTitle(tx, t),
    category: categoryText(tx, t),
    time: [
      tx.account ? accountLabel(tx.account) : null,
      withDate ? shortDate(day, locale) : null,
      time,
    ]
      .filter(Boolean)
      .join(' · '),
    amount: formatMoney(signed, tx.currency, locale, { sign }),
    variant: dir === 'in' ? 'income' : dir === 'out' ? 'expense' : 'neutral',
    status: movementStatus(tx),
    iconKey:
      tx.type === 'transfer'
        ? // The card's side of a transfer into it is the card's payment.
          tx.account?.type === 'credit'
          ? 'cardPayment'
          : 'transfer'
        : tx.type === 'adjustment'
          ? 'card'
          : tx.type === 'income' && !tx.category
            ? 'income'
            : categoryIconKey(categories, tx.category?.id),
    day,
    isPrivate: Boolean(tx.isPrivate),
    link: tx.type === 'transfer' ? null : (tx.paymentLink ?? null),
  };
}

/** Rows grouped by day, newest first (the API's order is kept inside a day). */
export function groupByDay<R extends TransactionRow>(
  rows: ReadonlyArray<R>,
  today: DayKey,
  locale: Locale,
): TransactionGroup<R>[] {
  const groups = new Map<DayKey, R[]>();
  for (const row of rows) {
    const group = groups.get(row.day);
    if (group) group.push(row);
    else groups.set(row.day, [row]);
  }
  return [...groups.entries()]
    .sort(([a], [b]) => (a < b ? 1 : a > b ? -1 : 0))
    .map(([day, dayRows]) => ({
      day,
      heading: dayHeading(day, today, locale),
      rows: dayRows,
    }));
}

/** "Ocultar montos": a movement row with its amount masked (direction and color stay). */
export function maskTransactionRow<T extends TransactionRow>(row: T): T {
  return maskLabelsDeep(row);
}
