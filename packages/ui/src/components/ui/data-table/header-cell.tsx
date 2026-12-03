'use client';

import * as React from 'react';
import { flexRender, type Header } from '@tanstack/react-table';
import { ArrowDownIcon, ArrowUpDownIcon, ArrowUpIcon } from 'lucide-react';

import { cn } from '../../../lib/utils';
import { TableHead } from '../table';
import { alignClass, type DataTableLabels } from './labels';

/** A column header; a sortable one is a button with the sort direction. */
export function HeaderCell<TData>({
  header,
  labels,
}: {
  header: Header<TData, unknown>;
  labels: DataTableLabels;
}) {
  const meta = header.column.columnDef.meta;
  const sorted = header.column.getIsSorted();
  const content = header.isPlaceholder
    ? null
    : flexRender(header.column.columnDef.header, header.getContext());
  const SortIcon =
    sorted === 'asc'
      ? ArrowUpIcon
      : sorted === 'desc'
        ? ArrowDownIcon
        : ArrowUpDownIcon;
  return (
    <TableHead
      aria-sort={
        sorted === 'asc'
          ? 'ascending'
          : sorted === 'desc'
            ? 'descending'
            : undefined
      }
      className={cn(alignClass(meta), meta?.headerClassName)}
    >
      {header.column.getCanSort() ? (
        <button
          type="button"
          onClick={header.column.getToggleSortingHandler()}
          aria-label={labels.sortBy(
            typeof header.column.columnDef.header === 'string'
              ? header.column.columnDef.header
              : header.column.id,
          )}
          className={cn(
            '-mx-1 inline-flex items-center gap-1 rounded-sm px-1 uppercase outline-none hover:text-on-background focus-visible:ring-[3px] focus-visible:ring-ring/50',
            sorted && 'text-on-background',
          )}
        >
          {content}
          <SortIcon
            aria-hidden
            className={cn('size-3.5', !sorted && 'opacity-50')}
          />
        </button>
      ) : (
        content
      )}
    </TableHead>
  );
}
