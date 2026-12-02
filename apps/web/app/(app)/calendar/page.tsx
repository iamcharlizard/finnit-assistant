import { redirect } from 'next/navigation';

import { paymentsHrefOf } from '@/lib/payments/old-links';

/** "Calendar" joined "Pagos": old links land on the matching tab. */
export default async function CalendarPage({
  searchParams,
}: PageProps<'/calendar'>) {
  redirect(paymentsHrefOf(await searchParams, 'calendar'));
}
