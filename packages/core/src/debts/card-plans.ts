/**
 * A credit card's "Pagos a meses" tab: its purchases in installments, as
 * the debts screen lists them. Loaded on the client when the tab opens.
 */
import {
  ACCOUNT_FIELDS,
  type ApiAccount,
  type Connection,
} from '../finance/types';
import type { BudgetCategory } from '../budgets/types';
import { DEBTS_PAGE } from './request';
import { DEBT_FIELDS, isCardInstallments, type ApiDebt } from './types';

/** A debt's fields plus what the card's tab needs (`cardBalanceFrom`). */
export const CARD_PLAN_FIELDS = `${DEBT_FIELDS} cardBalanceFrom`;

export const CARD_PLANS_QUERY = `query CardPlans($first: Int!) {
  debts(first: $first) { edges { node { ${CARD_PLAN_FIELDS} } } }
  accounts(first: 100) { edges { node { ${ACCOUNT_FIELDS} } } }
  categories { id name parentId key kind icon }
  bankConnections { status accounts { accountId } }
}`;

export const cardPlansVariables = () => ({ first: DEBTS_PAGE });

export interface CardPlansResult {
  debts: Connection<ApiDebt>;
  accounts: Connection<ApiAccount>;
  categories: BudgetCategory[];
  bankConnections?: {
    status: string | null;
    accounts: { accountId: string | null }[];
  }[];
}

/**
 * Accounts any bank connection brought in (a revoked one's too, as the API
 * counts them): the rest are manual cards.
 */
export function bankLinkedAccountIds(
  connections: ReadonlyArray<{
    accounts: ReadonlyArray<{ accountId: string | null }>;
  }> = [],
): Set<string> {
  return new Set(
    connections.flatMap((c) =>
      c.accounts.flatMap((a) => (a.accountId ? [a.accountId] : [])),
    ),
  );
}

/**
 * A running purchase in installments that asks "¿Ya está en el saldo?":
 * on a manual card, without its expense or reversal, and never answered
 * (`cardBalanceFrom` null). Answer with `setCardPlanBalance`.
 */
export function needsBalanceAnswer(
  debt: Pick<
    ApiDebt,
    | 'loanType'
    | 'status'
    | 'linkedAccountId'
    | 'purchaseTransactionId'
    | 'reversalTransactionId'
    | 'cardBalanceFrom'
  >,
  /** `bankLinkedAccountIds(result.bankConnections)`. */
  linkedIds: ReadonlySet<string>,
): boolean {
  return (
    debt.loanType === 'card_installments' &&
    debt.status === 'active' &&
    Boolean(debt.linkedAccountId) &&
    !linkedIds.has(debt.linkedAccountId!) &&
    !debt.purchaseTransactionId &&
    !debt.reversalTransactionId &&
    !debt.cardBalanceFrom
  );
}

/** The card's purchases in installments: running first, then paid off. */
export function cardPlansOf(
  debts: ReadonlyArray<ApiDebt>,
  accountId: string,
): ApiDebt[] {
  return debts
    .filter((d) => d.linkedAccountId === accountId && isCardInstallments(d))
    .sort(
      (a, b) =>
        Number(a.status === 'paid_off') - Number(b.status === 'paid_off') ||
        (b.startDate ?? '').localeCompare(a.startDate ?? ''),
    );
}
