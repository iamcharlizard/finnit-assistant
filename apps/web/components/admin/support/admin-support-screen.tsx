'use client';

import * as React from 'react';
import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';

import { Button } from '@finnit/ui/components/ui/button';
import { BodyMd } from '@finnit/ui/components/ui/typography';

import { adminErrorMessage } from '@/lib/admin/errors';
import {
  SUPPORT_PAGE_SIZE,
  SUPPORT_REQUESTS_QUERY,
  supportHref,
  type SupportFilters,
  type SupportRequestNode,
  type SupportRequestsPage,
} from '@/lib/admin/support';
import { gql } from '@/lib/graphql/client';
import { SupportFiltersBar } from './support-filters';
import { SupportRequestCard } from './support-request-card';
import { SupportRequestDialog } from './support-request-dialog';
import { SupportRequestsTable } from './support-requests-table';

type Connection = SupportRequestsPage['supportRequests'];

/**
 * /admin/support: what people sent from the public support page. Filters
 * live in the URL (the server loads the first page); "Cargar más" and
 * saving a request run on the client.
 */
export function AdminSupportScreen({
  initial,
  filters,
  openId,
}: {
  initial: Connection;
  filters: SupportFilters;
  openId: string | null;
}) {
  const t = useTranslations();
  const router = useRouter();
  const [requests, setRequests] = React.useState(() =>
    initial.edges.map((e) => e.node),
  );
  const [page, setPage] = React.useState(initial.pageInfo);
  const [loadingMore, setLoadingMore] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [open, setOpen] = React.useState<SupportRequestNode | null>(
    () => requests.find((r) => r.id === openId) ?? null,
  );

  const filtered = Boolean(filters.status || filters.topic);
  const onOpen = React.useCallback(
    (request: SupportRequestNode) => setOpen(request),
    [],
  );

  function close() {
    setOpen(null);
    // Arrived from a notification: don't open it again on refresh.
    if (openId) router.replace(supportHref(filters), { scroll: false });
  }

  function saved(request: SupportRequestNode) {
    setRequests((list) => list.map((r) => (r.id === request.id ? request : r)));
    close();
  }

  async function loadMore() {
    setLoadingMore(true);
    setError(null);
    try {
      const data = await gql<SupportRequestsPage>(SUPPORT_REQUESTS_QUERY, {
        first: SUPPORT_PAGE_SIZE,
        after: page.endCursor,
        ...filters,
      });
      const known = new Set(requests.map((r) => r.id));
      setRequests((list) => [
        ...list,
        ...data.supportRequests.edges
          .map((e) => e.node)
          .filter((r) => !known.has(r.id)),
      ]);
      setPage(data.supportRequests.pageInfo);
    } catch (e) {
      setError(adminErrorMessage(e, t));
    } finally {
      setLoadingMore(false);
    }
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-3 @2xl:flex-row @2xl:items-center @2xl:justify-between">
        <BodyMd className="text-on-surface-variant">
          {t('admin.support.count', { count: initial.totalCount })}
        </BodyMd>
        <SupportFiltersBar
          filters={filters}
          onChange={(next) => router.push(supportHref(next))}
        />
      </div>

      {requests.length === 0 ? (
        <BodyMd className="rounded-card bg-track p-6 text-center text-on-surface-variant">
          {filtered ? t('admin.support.noMatch') : t('admin.support.empty')}
        </BodyMd>
      ) : (
        <>
          <SupportRequestsTable
            requests={requests}
            onOpen={onOpen}
            className="hidden rounded-card border border-glass-border bg-glass p-2 @3xl:block"
          />
          <div className="flex flex-col gap-3 @3xl:hidden">
            {requests.map((request) => (
              <SupportRequestCard
                key={request.id}
                request={request}
                onOpen={onOpen}
              />
            ))}
          </div>
        </>
      )}

      {error ? (
        <p role="alert" className="text-[13px] text-expense">
          {error}
        </p>
      ) : null}
      {page.hasNextPage ? (
        <Button
          variant="outline"
          className="self-center"
          disabled={loadingMore}
          onClick={() => void loadMore()}
        >
          {loadingMore ? t('common.loading') : t('common.loadMore')}
        </Button>
      ) : null}

      {open ? (
        <SupportRequestDialog
          key={open.id}
          request={open}
          onClose={close}
          onSaved={saved}
        />
      ) : null}
    </div>
  );
}
