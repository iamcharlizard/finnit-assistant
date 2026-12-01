/**
 * The filter bar of "Pagos" → Pagos: what is still to pay (or to reconcile)
 * in date order by default, "Mostrar pagados" to see the rest, a search by
 * name and the kinds and accounts. Kept in the URL like the recurring
 * expenses' filters.
 */
import type { RecurringKind } from '../finance/types';
import { normalizeSearch } from '../text/option-search';
import { RECURRING_KINDS } from './types';
import type { PaymentItem } from './view';

export interface PaymentFilters {
  q: string;
  /** Off: only payments still to pay or to reconcile. */
  showPaid: boolean;
  /** Empty: every kind. */
  kinds: RecurringKind[];
  /** Account ids; NO_ACCOUNT for payments without one. Empty: every one. */
  accounts: string[];
}

/** The "Sin cuenta" option of the account filter. */
export const NO_PAYMENT_ACCOUNT = 'none';

export const DEFAULT_PAYMENT_FILTERS: PaymentFilters = {
  q: '',
  showPaid: false,
  kinds: [],
  accounts: [],
};

type Params = Record<string, string | string[] | undefined>;

const one = (value: string | string[] | undefined) =>
  typeof value === 'string' ? value : undefined;
const list = (value: string | string[] | undefined) =>
  (one(value) ?? '')
    .split(',')
    .map((v) => v.trim())
    .filter(Boolean);

/** `?q=&paid=1&kind=a,b&account=x` → filters; unknown values are dropped. */
export function parsePaymentFilters(params: Params): PaymentFilters {
  return {
    q: (one(params.q) ?? '').slice(0, 80),
    showPaid: one(params.paid) === '1',
    kinds: [
      ...new Set(
        list(params.kind).filter((k): k is RecurringKind =>
          (RECURRING_KINDS as readonly string[]).includes(k),
        ),
      ),
    ],
    accounts: [...new Set(list(params.account))],
  };
}

/** The filters as URL params (defaults left out: undefined clears them). */
export function paymentFilterParams(
  filters: PaymentFilters,
): Record<'q' | 'paid' | 'kind' | 'account', string | undefined> {
  return {
    q: filters.q.trim() || undefined,
    paid: filters.showPaid ? '1' : undefined,
    kind: filters.kinds.length ? filters.kinds.join(',') : undefined,
    account: filters.accounts.length ? filters.accounts.join(',') : undefined,
  };
}

/** How many filters differ from the default (the "Filtros" badge; the search and "Mostrar pagados" have their own controls). */
export function activePaymentFilters(filters: PaymentFilters): number {
  return (filters.kinds.length ? 1 : 0) + (filters.accounts.length ? 1 : 0);
}

/** Still to pay, or paid but waiting to be reconciled. */
export function isPending(item: PaymentItem): boolean {
  return item.open || item.reconcile !== null;
}

export function applyPaymentFilters(
  items: ReadonlyArray<PaymentItem>,
  filters: PaymentFilters,
): PaymentItem[] {
  const q = normalizeSearch(filters.q.trim());
  return items.filter((item) => {
    if (!filters.showPaid && !isPending(item)) return false;
    if (filters.kinds.length && !filters.kinds.includes(item.kind)) {
      return false;
    }
    if (filters.accounts.length) {
      const account = item.accountId ?? NO_PAYMENT_ACCOUNT;
      if (!filters.accounts.includes(account)) return false;
    }
    if (q) {
      const text = normalizeSearch(
        [item.name, item.accountLabel ?? ''].join(' '),
      );
      if (!text.includes(q)) return false;
    }
    return true;
  });
}

/** The kinds and accounts the payments have, for the filter's choices. */
export function paymentFilterChoices(
  items: ReadonlyArray<PaymentItem>,
  noAccountLabel: string,
): {
  kinds: RecurringKind[];
  accounts: { value: string; label: string }[];
} {
  const kinds = new Set(items.map((i) => i.kind));
  const accounts = new Map<string, string>();
  for (const item of items) {
    accounts.set(
      item.accountId ?? NO_PAYMENT_ACCOUNT,
      item.accountLabel ?? noAccountLabel,
    );
  }
  return {
    kinds: RECURRING_KINDS.filter((k) => kinds.has(k)),
    accounts: [...accounts].map(([value, label]) => ({ value, label })),
  };
}
