import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';

import { AdminFeaturesScreen } from '@/components/admin/features/admin-features-screen';
import {
  FEATURE_FLAGS_QUERY,
  type FeatureFlagsData,
} from '@/lib/admin/feature-flags';
import { serverGraphql } from '@/lib/api/server-graphql';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations();
  return { title: t('pageTitles.adminFeatures') };
}

/** /admin/settings/features: who sees each feature being rolled out. */
export default async function AdminFeaturesPage() {
  const data = await serverGraphql<FeatureFlagsData>(FEATURE_FLAGS_QUERY);
  return <AdminFeaturesScreen initial={data.featureFlags} />;
}
