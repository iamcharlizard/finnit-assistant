/**
 * The recurring payments screen's request, shared by the web loader and
 * the mobile app.
 */
import { endOfDayIso, startOfDayIso } from '../finance/dates';
import {
  ACCOUNT_FIELDS,
  type ApiAccount,
  type Connection,
} from '../finance/types';
import { visibleRange, type RecurringView } from './range';
import {
  RECURRING_EXPENSE_FIELDS,
  RECURRING_PAYMENT_FIELDS,
  type ApiRecurringCategory,
  type ApiRecurringExpense,
  type ApiRecurringPayment,
} from './types';
import type { RecurringData } from './view';

/** Far more than anyone has; the list isn't paginated on screen. */
export const EXPENSES_PAGE = 200;

/**
 * `$exclude`: leave out card purchases in installments (the recurring
 * screen: they live in the card's "Pagos a meses"); the calendar keeps
 * them, they are payments too.
 */
export const RECURRING_QUERY = `query Recurring($from: DateTime!, $to: DateTime!, $first: Int!, $exclude: Boolean = false) {
  upcomingPayments(from: $from, to: $to, excludeCardInstallments: $exclude) { ${RECURRING_PAYMENT_FIELDS} }
  active: recurringExpenses(first: $first, active: true, excludeCardInstallments: $exclude) { edges { node { ${RECURRING_EXPENSE_FIELDS} } } }
  paused: recurringExpenses(first: $first, active: false, excludeCardInstallments: $exclude) { edges { node { ${RECURRING_EXPENSE_FIELDS} } } }
  recurringExpensesSummary(excludeCardInstallments: $exclude) { totals { currency monthlyCost } }
  accounts(first: 100) { edges { node { ${ACCOUNT_FIELDS} } } }
  categories { id name parentId key kind icon }
  bankConnections { status accounts { accountId } }
}`;

export interface RecurringResult {
  upcomingPayments: ApiRecurringPayment[];
  active: Connection<ApiRecurringExpense>;
  paused: Connection<ApiRecurringExpense>;
  recurringExpensesSummary: {
    totals: { currency: string; monthlyCost: number }[];
  };
  accounts: Connection<ApiAccount>;
  categories: ApiRecurringCategory[];
  /** Which accounts update on their own (a payment on another one waits to be recorded). */
  bankConnections?: {
    status: string | null;
    accounts: { accountId: string | null }[];
  }[];
}

export function recurringVariables(
  view: RecurringView,
  date: string,
  {
    excludeCardInstallments = false,
  }: { excludeCardInstallments?: boolean } = {},
) {
  const range = visibleRange(view, date);
  return {
    from: startOfDayIso(range.start),
    to: endOfDayIso(range.end),
    first: EXPENSES_PAGE,
    exclude: excludeCardInstallments,
  };
}

export function recurringData(data: RecurringResult): RecurringData {
  return {
    payments: data.upcomingPayments,
    expenses: [...data.active.edges, ...data.paused.edges].map((e) => e.node),
    accounts: data.accounts.edges.map((e) => e.node),
    categories: data.categories,
    monthlyTotals: data.recurringExpensesSummary.totals,
    syncedAccountIds: syncedAccountIds(data.bankConnections ?? []),
  };
}

/** The accounts a live bank connection updates (their payments arrive with the sync). */
export function syncedAccountIds(
  connections: {
    status: string | null;
    accounts: { accountId: string | null }[];
  }[],
): Set<string> {
  return new Set(
    connections
      .filter((c) => c.status !== 'revoked')
      .flatMap((c) =>
        c.accounts.flatMap((a) => (a.accountId ? [a.accountId] : [])),
      ),
  );
}
