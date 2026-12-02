/**
 * One movement's detail, shared by the web (server loader) and the mobile
 * app: the query result turned into the screen's data.
 */
import type { DayKey } from '../finance/dates';
import type { EntryAccount } from '../new-entry/graphql';
import type { Localizer } from '../i18n/translator';
import { detailFormOf, type DetailForm } from './form';
import type { DetailCategory, TransactionDetail } from './types';
import { toTransactionDetailView, type TransactionDetailView } from './view';

export { TRANSACTION_DETAIL_QUERY } from './types';

export interface TransactionDetailResult {
  transaction: TransactionDetail;
  categories: DetailCategory[];
  /** The user's open credit cards. */
  creditCards?: { edges: { node: { id: string } }[] };
  /** The open accounts a manual expense or income can move to on edit. */
  accountChoices?: { edges: { node: EntryAccount }[] };
}

export interface TransactionDetailData {
  today: DayKey;
  /** The movement as the API returned it (e.g. for "Marcar como duplicado"). */
  transaction: TransactionDetail;
  view: TransactionDetailView;
  form: DetailForm;
  currency: string;
  /** Income or expense: which categories the picker lists first. */
  categoryKind: 'expense' | 'income';
  categories: DetailCategory[];
  /** The accounts it can move to ("Cuenta" in the edit form; empty when it can't move). */
  accounts: EntryAccount[];
}

export function buildTransactionDetailData(
  data: TransactionDetailResult,
  today: DayKey,
  l: Localizer,
): TransactionDetailData {
  const tx = data.transaction;
  return {
    today,
    transaction: tx,
    view: toTransactionDetailView(
      tx,
      today,
      l,
      (data.creditCards?.edges ?? []).map((e) => e.node.id),
    ),
    form: detailFormOf(tx),
    currency: tx.currency,
    categoryKind: tx.type === 'income' ? 'income' : 'expense',
    categories: data.categories,
    accounts: (data.accountChoices?.edges ?? []).map((e) => e.node),
  };
}
