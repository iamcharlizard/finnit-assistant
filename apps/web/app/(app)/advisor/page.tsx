import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { getTranslations } from 'next-intl/server';

import { AdvisorScreen } from '@/components/screens/advisor/advisor-screen';
import { loadAdvisor } from '@/lib/advisor/load';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations();
  return { title: t('pageTitles.advisor') };
}

export default async function AdvisorPage({
  searchParams,
}: PageProps<'/advisor'>) {
  const params = await searchParams;
  const c = typeof params.c === 'string' && params.c ? params.c : null;
  // Behind the `advisor` feature flag: hiding the nav entry isn't enough.
  const data = await loadAdvisor(c);
  if (!data) notFound();
  return (
    <AdvisorScreen
      // A new ?c= from a link (not from the chat itself) starts fresh.
      key={data.conversation?.id ?? 'new'}
      data={data}
    />
  );
}
