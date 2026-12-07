'use client';

import * as React from 'react';
import { useTranslations } from 'next-intl';

import { DataTable, type ColumnDef } from '@finnit/ui/components/ui/data-table';

import { useTableLabels } from '@/components/use-table-labels';
import { formatCount, type AdvisorUsageRow } from '@/lib/admin/advisor-usage';

const NUMERIC = {
  align: 'right' as const,
  cellClassName: 'whitespace-nowrap tabular-nums',
};

/** Who used the advisor in the month, most tokens first. */
export function UsageUsersTable({ rows }: { rows: AdvisorUsageRow[] }) {
  const t = useTranslations('admin.ai.usage');
  const labels = useTableLabels();
  const columns = React.useMemo<ColumnDef<AdvisorUsageRow>[]>(() => {
    const count = (key: keyof AdvisorUsageRow, header: string) =>
      ({
        accessorKey: key,
        header,
        enableSorting: true,
        cell: ({ getValue }) => formatCount(getValue<number>()),
        meta: NUMERIC,
      }) satisfies ColumnDef<AdvisorUsageRow>;
    return [
      {
        accessorKey: 'user',
        header: t('columns.user'),
        enableSorting: true,
        cell: ({ row }) => (
          <span className="flex min-w-0 flex-col">
            <span className="truncate font-medium">{row.original.user}</span>
            {row.original.email && row.original.email !== row.original.user ? (
              <span className="truncate text-xs text-on-surface-variant">
                {row.original.email}
              </span>
            ) : null}
          </span>
        ),
      },
      count('messages', t('columns.messages')),
      count('calls', t('columns.calls')),
      count('inputTokens', t('columns.inputTokens')),
      count('outputTokens', t('columns.outputTokens')),
      {
        accessorKey: 'lastUsed',
        header: t('columns.lastUsed'),
        enableSorting: true,
        sortingFn: 'text',
        meta: NUMERIC,
      },
    ];
  }, [t]);

  return (
    <DataTable
      columns={columns}
      data={rows}
      getRowId={(row) => row.id}
      labels={labels}
      className="rounded-card border border-outline bg-surface"
    />
  );
}
