'use client';

import * as React from 'react';

import type { SummaryFilters } from '@/lib/payments/summary-filter';
import {
  withExpenseFilters,
  type ExpenseFilters,
} from '@finnit/core/recurring/filters';
import {
  paymentFilterParams,
  type PaymentFilters,
} from '@finnit/core/recurring/payment-filters';
import {
  PAYMENTS_TABS,
  parseTab,
  withTab,
  type PaymentsTab,
} from '@finnit/core/recurring/tabs';

/** Rewrites the URL's query (no navigation) so a reload keeps the state. */
function replaceSearch(search: string) {
  window.history.replaceState(null, '', `${window.location.pathname}${search}`);
}

/**
 * The Pagos screen's tab and filters: kept across tab switches and mirrored
 * in the URL (the summary's filters stay on the page only).
 */
export function usePaymentsUrlState({
  initialTab,
  initialExpenseFilters,
  initialPaymentFilters,
}: {
  initialTab: PaymentsTab;
  initialExpenseFilters: ExpenseFilters;
  initialPaymentFilters: PaymentFilters;
}) {
  const [tab, setTab] = React.useState(initialTab);
  const [paymentFilters, setPaymentFilters] = React.useState(
    initialPaymentFilters,
  );
  const [expenseFilters, setExpenseFilters] = React.useState(
    initialExpenseFilters,
  );
  const [summaryFilters, setSummaryFilters] = React.useState<SummaryFilters>({
    account: null,
    kind: null,
  });

  function changeTab(value: string) {
    const next = parseTab(PAYMENTS_TABS, value);
    setTab(next);
    replaceSearch(withTab(PAYMENTS_TABS, window.location.search, next));
  }

  function changePaymentFilters(next: PaymentFilters) {
    setPaymentFilters(next);
    const params = new URLSearchParams(window.location.search);
    for (const [key, value] of Object.entries(paymentFilterParams(next))) {
      if (value === undefined) params.delete(key);
      else params.set(key, value);
    }
    const query = params.toString();
    replaceSearch(query ? `?${query}` : '');
  }

  function changeExpenseFilters(next: ExpenseFilters) {
    setExpenseFilters(next);
    replaceSearch(withExpenseFilters(window.location.search, next));
  }

  return {
    tab,
    changeTab,
    paymentFilters,
    changePaymentFilters,
    expenseFilters,
    changeExpenseFilters,
    summaryFilters,
    setSummaryFilters,
  };
}
