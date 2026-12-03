'use client';

import * as React from 'react';
import { useTranslations } from 'next-intl';

import { Button } from '@finnit/ui/components/ui/button';
import { DataTable, type ColumnDef } from '@finnit/ui/components/ui/data-table';

import { useTableLabels } from '@/components/use-table-labels';
import {
  messagePreview,
  receivedAt,
  type SupportRequestNode,
} from '@/lib/admin/support';
import { SupportStatusBadge } from './support-status-badge';

/** Wide content (@3xl): one row per request, newest first. */
export function SupportRequestsTable({
  requests,
  onOpen,
  className,
}: {
  requests: SupportRequestNode[];
  onOpen: (request: SupportRequestNode) => void;
  className?: string;
}) {
  const t = useTranslations();
  const labels = useTableLabels();

  const columns = React.useMemo<ColumnDef<SupportRequestNode>[]>(
    () => [
      {
        id: 'received',
        accessorFn: (row) => receivedAt(row.createdAt),
        header: t('admin.support.columns.received'),
        enableSorting: true,
        sortingFn: 'text',
        meta: { cellClassName: 'whitespace-nowrap tabular-nums' },
      },
      {
        accessorKey: 'name',
        header: t('admin.support.columns.from'),
        cell: ({ row }) => (
          <>
            <p className="truncate font-medium">{row.original.name}</p>
            <p className="truncate text-[13px] text-on-surface-variant">
              {row.original.email}
            </p>
          </>
        ),
        meta: { cellClassName: 'max-w-56' },
      },
      {
        id: 'topic',
        header: t('admin.support.columns.topic'),
        cell: ({ row }) => (
          <>
            <p className="font-medium">
              {t(`support.topics.${row.original.topic}`)}
            </p>
            <p className="truncate text-[13px] text-on-surface-variant">
              {messagePreview(row.original.message, 60)}
            </p>
          </>
        ),
        meta: { cellClassName: 'max-w-72' },
      },
      {
        id: 'status',
        header: t('admin.support.columns.status'),
        cell: ({ row }) => <SupportStatusBadge status={row.original.status} />,
      },
      {
        id: 'open',
        header: () => (
          <span className="sr-only">{t('admin.support.open')}</span>
        ),
        cell: ({ row }) => (
          <Button
            variant="outline"
            size="sm"
            onClick={() => onOpen(row.original)}
            aria-label={t('admin.support.openFrom', {
              name: row.original.name,
            })}
          >
            {t('admin.support.open')}
          </Button>
        ),
        meta: { align: 'right' },
      },
    ],
    [t, onOpen],
  );

  return (
    <DataTable
      columns={columns}
      data={requests}
      getRowId={(row) => row.id}
      pageSize={10}
      pageSizes={[10, 25, 50]}
      labels={labels}
      className={className}
    />
  );
}
