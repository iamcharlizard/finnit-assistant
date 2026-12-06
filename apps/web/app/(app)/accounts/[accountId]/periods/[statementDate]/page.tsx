import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { getTranslations } from 'next-intl/server';

import { CardPeriodScreen } from '@/components/screens/card-period/card-period-screen';
import { loadCardPeriod } from '@/lib/accounts/card-period-load';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations();
  return { title: t('pageTitles.cards') };
}

/** One credit card cycle: its movements, the payments to it and its installments. */
export default async function CardPeriodPage({
  params,
}: PageProps<'/accounts/[accountId]/periods/[statementDate]'>) {
  const { accountId, statementDate } = await params;
  const data = await loadCardPeriod(accountId, statementDate);
  if (!data) notFound();
  return <CardPeriodScreen data={data} />;
}
