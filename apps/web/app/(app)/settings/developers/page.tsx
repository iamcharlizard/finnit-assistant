import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';

import { DevelopersScreen } from '@/components/screens/developers/developers-screen';
import { loadDevelopers, publicApiUrl } from '@/lib/developers/load';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations();
  return { title: t('pageTitles.developers') };
}

export default async function DevelopersPage() {
  return <DevelopersScreen data={await loadDevelopers()} apiUrl={publicApiUrl()} />;
}
