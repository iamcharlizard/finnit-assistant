'use client';

import * as React from 'react';
import { SimpleTable } from '@finnit/ui/components/advisor/simple-table';
import { TONE_TEXT } from '@finnit/ui/components/advisor/tone';
import { Button } from '@finnit/ui/components/ui/button';
import { DataTable, type ColumnDef } from '@finnit/ui/components/ui/data-table';
import { cn } from '@finnit/ui/lib/utils';

import { useTableLabels } from '@/components/use-table-labels';
import type { TableView } from '@finnit/core/advisor/view';

type Row = TableView['rows'][number];

/**
 * Inline: the first rows and "Ver todo (12)". Full screen: every row in a
 * DataTable (pages, sortable by text).
 */
export function TableBlock({
  view,
  full,
  onSeeAll,
}: {
  view: TableView;
  full: boolean;
  onSeeAll?: () => void;
}) {
  if (full) return <FullTable view={view} />;
  return (
    <div className="flex flex-col gap-1">
      <SimpleTable
        columns={view.columns}
        rows={view.rows}
        totals={view.totals}
        maxRows={view.maxRows}
        caption={view.title ?? undefined}
      />
      {view.seeAllLabel && onSeeAll ? (
        <Button variant="link" size="sm" className="self-start" onClick={onSeeAll}>
          {view.seeAllLabel}
        </Button>
      ) : null}
    </div>
  );
}

function FullTable({ view }: { view: TableView }) {
  const labels = useTableLabels();
  const columns = React.useMemo<ColumnDef<Row>[]>(
    () =>
      view.columns.map((c) => ({
        id: c.key,
        header: c.label,
        accessorFn: (row: Row) => row.cells[c.key] ?? '',
        meta: {
          ...(c.align === 'right' ? { align: 'right' as const } : {}),
        },
        cell: ({ row }) => (
          <span
            className={cn(
              'tabular-nums',
              c.align === 'right' && TONE_TEXT[row.original.tone ?? 'neutral'],
            )}
          >
            {row.original.cells[c.key] ?? ''}
          </span>
        ),
      })),
    [view.columns],
  );
  return (
    <div className="flex flex-col gap-3">
      <DataTable
        columns={columns}
        data={view.rows}
        getRowId={(row) => row.id}
        pageSize={10}
        labels={labels}
      />
      {view.totals ? (
        <SimpleTable
          columns={view.columns}
          rows={[]}
          totals={view.totals}
        />
      ) : null}
    </div>
  );
}
