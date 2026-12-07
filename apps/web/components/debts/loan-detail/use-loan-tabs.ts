'use client';

import * as React from 'react';

import { useUrlTab } from '@/components/use-url-tab';

/** Every tab a loan's page can have, in the order they show. */
export const LOAN_DETAIL_TABS = [
  'details',
  'amortization',
  'lent',
  'scheduled',
  'payments',
] as const;
export type LoanDetailTab = (typeof LOAN_DETAIL_TABS)[number];

/**
 * The tabs this loan has, with the current one kept in `?tab=` (a value it
 * doesn't have lands on "Detalles"): the amortization table except for
 * personal loans, each amount for personal loans and purchase financing,
 * "Programados" for personal loans with scheduled payments, and
 * "Registrados" (`payments`, the value older links already use).
 */
export function useLoanTabs({
  personal,
  lent,
  scheduled,
}: {
  personal: boolean;
  lent: boolean;
  scheduled: boolean;
}) {
  const tabs = React.useMemo(() => {
    const shown = new Set<LoanDetailTab>(['details', 'payments']);
    if (!personal) shown.add('amortization');
    if (lent) shown.add('lent');
    if (personal && scheduled) shown.add('scheduled');
    const [first, ...rest] = LOAN_DETAIL_TABS.filter((tab) => shown.has(tab));
    return [first ?? 'details', ...rest] as [LoanDetailTab, ...LoanDetailTab[]];
  }, [personal, lent, scheduled]);
  const [tab, setTab] = useUrlTab(tabs);
  return { tabs, tab, setTab, has: (t: LoanDetailTab) => tabs.includes(t) };
}
