'use client';

import * as React from 'react';
import type { Table } from '@tanstack/react-table';
import {
  ChevronLeftIcon,
  ChevronRightIcon,
  ChevronsLeftIcon,
  ChevronsRightIcon,
} from 'lucide-react';

import { Button } from '../button';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '../select';
import type { DataTableLabels } from './labels';

/** Rows-per-page selector, "Page x of y" and the first/previous/next/last buttons. */
export function TablePager<TData>({
  table,
  labels,
  page,
  pageCount,
  pageSize,
  pageSizes,
  onPageSizeChange,
}: {
  table: Table<TData>;
  labels: DataTableLabels;
  /** 1-based page shown. */
  page: number;
  pageCount: number;
  pageSize: number;
  pageSizes: number[];
  onPageSizeChange: (size: number) => void;
}) {
  return (
    <div className="flex flex-wrap items-center justify-end gap-x-6 gap-y-2 border-t border-outline px-3 py-2">
      <div className="flex items-center gap-2 text-sm text-on-surface-variant">
        <span aria-hidden>{labels.rowsPerPage}</span>
        <Select
          value={String(pageSize)}
          onValueChange={(value) => onPageSizeChange(Number(value))}
        >
          <SelectTrigger
            aria-label={labels.rowsPerPage}
            className="min-h-9 w-20 px-3"
          >
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {pageSizes.map((size) => (
              <SelectItem key={size} value={String(size)}>
                {size}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
      <div className="flex items-center gap-1">
        <span
          aria-live="polite"
          className="mr-2 text-sm whitespace-nowrap text-on-surface-variant tabular-nums"
        >
          {labels.page(page, pageCount)}
        </span>
        <Button
          type="button"
          variant="ghost"
          size="icon"
          aria-label={labels.firstPage}
          disabled={!table.getCanPreviousPage()}
          onClick={() => table.setPageIndex(0)}
        >
          <ChevronsLeftIcon aria-hidden />
        </Button>
        <Button
          type="button"
          variant="ghost"
          size="icon"
          aria-label={labels.previousPage}
          disabled={!table.getCanPreviousPage()}
          onClick={() => table.previousPage()}
        >
          <ChevronLeftIcon aria-hidden />
        </Button>
        <Button
          type="button"
          variant="ghost"
          size="icon"
          aria-label={labels.nextPage}
          disabled={!table.getCanNextPage()}
          onClick={() => table.nextPage()}
        >
          <ChevronRightIcon aria-hidden />
        </Button>
        <Button
          type="button"
          variant="ghost"
          size="icon"
          aria-label={labels.lastPage}
          disabled={!table.getCanNextPage()}
          onClick={() => table.setPageIndex(table.getPageCount() - 1)}
        >
          <ChevronsRightIcon aria-hidden />
        </Button>
      </div>
    </div>
  );
}
