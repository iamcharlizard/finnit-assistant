import { redirect } from 'next/navigation';

import { paymentsHrefOf } from '@/lib/payments/old-links';

/** "Recurring" joined "Pagos": old links land on the matching tab. */
export default async function RecurringPage({
  searchParams,
}: PageProps<'/recurring'>) {
  redirect(paymentsHrefOf(await searchParams, 'recurring'));
}
