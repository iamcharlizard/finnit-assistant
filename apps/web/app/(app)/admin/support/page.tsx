import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';

import { AdminSupportScreen } from '@/components/admin/support/admin-support-screen';
import {
  SUPPORT_PAGE_SIZE,
  SUPPORT_REQUESTS_QUERY,
  parseSupportFilters,
  requestToOpen,
  supportHref,
  type SupportRequestsPage,
} from '@/lib/admin/support';
import { serverGraphql } from '@/lib/api/server-graphql';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations();
  return { title: t('pageTitles.adminSupport') };
}

/** /admin/support: messages sent from the public support page (admins only). */
export default async function AdminSupportPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = await searchParams;
  const filters = parseSupportFilters(params);
  const data = await serverGraphql<SupportRequestsPage>(
    SUPPORT_REQUESTS_QUERY,
    { first: SUPPORT_PAGE_SIZE, ...filters },
  );
  return (
    // New filters are a new first page: start the list over.
    <AdminSupportScreen
      key={supportHref(filters)}
      initial={data.supportRequests}
      filters={filters}
      openId={requestToOpen(params)}
    />
  );
}
