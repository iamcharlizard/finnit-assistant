'use client';

import * as React from 'react';
import {
  flexRender,
  getCoreRowModel,
  getPaginationRowModel,
  getSortedRowModel,
  useReactTable,
  type ColumnDef,
  type RowData,
  type SortingState,
} from '@tanstack/react-table';

import { cn } from '../../lib/utils';
import { HeaderCell } from './data-table/header-cell';
import {
  alignClass,
  defaultLabels,
  type DataTableLabels,
} from './data-table/labels';
import { TablePager } from './data-table/table-pager';
import { Table, TableBody, TableCell, TableHeader, TableRow } from './table';

declare module '@tanstack/react-table' {
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  interface ColumnMeta<TData extends RowData, TValue> {
    /** Right-aligns header and cells (amounts). */
    align?: 'right';
    /** Extra classes for this column's header. */
    headerClassName?: string;
    /** Extra classes for this column's cells. */
    cellClassName?: string;
  }
}

interface DataTableProps<TData> {
  // Each column has its own value type; TanStack's own docs type them so.
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  columns: ColumnDef<TData, any>[];
  data: TData[];
  getRowId?: (row: TData, index: number) => string;
  /** Rows per page at first; the reader can change it. */
  pageSize?: number;
  pageSizes?: number[];
  /** false shows every row (no pager). */
  paginate?: boolean;
  initialSorting?: SortingState;
  /** Opens on the page that has this row (index in `data`). */
  initialRowIndex?: number;
  labels?: Partial<DataTableLabels>;
  className?: string;
  rowClassName?: (row: TData) => string | undefined;
}

/**
 * A table on TanStack Table: columns sort only when they say so
 * (`enableSorting`, default off here), rows come in pages with a rows-per-page
 * selector beside the pager. Column `meta` aligns amounts to the right.
 */
function DataTable<TData>({
  columns,
  data,
  getRowId,
  pageSize = 5,
  pageSizes = [5, 10, 25, 50],
  paginate = true,
  initialSorting = [],
  initialRowIndex = 0,
  labels: labelsProp,
  className,
  rowClassName,
}: DataTableProps<TData>) {
  const labels = { ...defaultLabels, ...labelsProp };
  const [sorting, setSorting] = React.useState<SortingState>(initialSorting);
  const [pagination, setPagination] = React.useState({
    pageIndex: paginate
      ? Math.floor(Math.max(0, initialRowIndex) / pageSize)
      : 0,
    pageSize,
  });

  const table = useReactTable({
    data,
    columns,
    getRowId,
    state: { sorting, pagination },
    onSortingChange: setSorting,
    onPaginationChange: setPagination,
    defaultColumn: { enableSorting: false },
    getCoreRowModel: getCoreRowModel(),
    getSortedRowModel: getSortedRowModel(),
    ...(paginate && { getPaginationRowModel: getPaginationRowModel() }),
    autoResetPageIndex: false,
  });

  const pageCount = Math.max(1, table.getPageCount());
  const page = Math.min(pagination.pageIndex + 1, pageCount);
  const showPager = paginate && data.length > Math.min(...pageSizes);

  return (
    <div data-slot="data-table" className={cn('flex flex-col', className)}>
      <Table>
        <TableHeader>
          {table.getHeaderGroups().map((group) => (
            <TableRow key={group.id} className="hover:bg-transparent">
              {group.headers.map((header) => (
                <HeaderCell key={header.id} header={header} labels={labels} />
              ))}
            </TableRow>
          ))}
        </TableHeader>
        <TableBody>
          {table.getRowModel().rows.length === 0 ? (
            <TableRow className="hover:bg-transparent">
              <TableCell
                colSpan={columns.length}
                className="py-8 text-center text-on-surface-variant"
              >
                {labels.empty}
              </TableCell>
            </TableRow>
          ) : (
            table.getRowModel().rows.map((row) => (
              // Every row is 56px, with or without a button: buttons in rows must be
              // at most 40px (Button has min-h-11, so override it with min-h-8).
              <TableRow
                key={row.id}
                className={cn('h-14', rowClassName?.(row.original))}
              >
                {row.getVisibleCells().map((cell) => {
                  const meta = cell.column.columnDef.meta;
                  return (
                    <TableCell
                      key={cell.id}
                      className={cn(
                        'py-2',
                        alignClass(meta),
                        meta?.align === 'right' &&
                          'whitespace-nowrap tabular-nums',
                        meta?.cellClassName,
                      )}
                    >
                      {flexRender(
                        cell.column.columnDef.cell,
                        cell.getContext(),
                      )}
                    </TableCell>
                  );
                })}
              </TableRow>
            ))
          )}
        </TableBody>
      </Table>

      {showPager ? (
        <TablePager
          table={table}
          labels={labels}
          page={page}
          pageCount={pageCount}
          pageSize={pagination.pageSize}
          pageSizes={pageSizes}
          onPageSizeChange={(size) =>
            setPagination({ pageIndex: 0, pageSize: size })
          }
        />
      ) : null}
    </div>
  );
}

export {
  DataTable,
  type DataTableProps,
  type DataTableLabels,
  type ColumnDef,
  type SortingState,
};
