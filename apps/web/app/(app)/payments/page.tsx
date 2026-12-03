import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';

import { PaymentsScreen } from '@/components/screens/payments/payments-screen';
import { todayKey } from '@finnit/core/finance/dates';
import { parseExpenseFilters } from '@finnit/core/recurring/filters';
import { parsePaymentFilters } from '@finnit/core/recurring/payment-filters';
import { parseDateParam, parseViewParam } from '@finnit/core/recurring/range';
import { PAYMENTS_TABS, parseTab } from '@finnit/core/recurring/tabs';
import { loadPayments } from '@/lib/payments/load';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations();
  return { title: t('pageTitles.payments') };
}

export default async function PaymentsPage({
  searchParams,
}: PageProps<'/payments'>) {
  const params = await searchParams;
  const tab = parseTab(PAYMENTS_TABS, params.tab);
  // The two lists share ?q=: the payments' search and the expenses' search
  // each read it only on their own tab.
  return (
    <PaymentsScreen
      data={await loadPayments({
        view: parseViewParam(params.view),
        // ?month= comes from old calendar links.
        date: parseDateParam(
          { date: params.date, month: params.month },
          todayKey(),
        ),
      })}
      initialTab={tab}
      initialExpenseFilters={parseExpenseFilters(
        tab === 'recurring' ? params : {},
      )}
      initialPaymentFilters={parsePaymentFilters(
        tab === 'payments' ? params : {},
      )}
    />
  );
}
