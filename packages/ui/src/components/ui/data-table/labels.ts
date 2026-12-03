export interface DataTableLabels {
  rowsPerPage: string;
  /** "Page 2 of 5". */
  page: (page: number, pageCount: number) => string;
  firstPage: string;
  previousPage: string;
  nextPage: string;
  lastPage: string;
  /** Accessible name of a sortable header's button. */
  sortBy: (column: string) => string;
  empty: string;
}

export const defaultLabels: DataTableLabels = {
  rowsPerPage: 'Rows per page',
  page: (page, pageCount) => `Page ${page} of ${pageCount}`,
  firstPage: 'First page',
  previousPage: 'Previous page',
  nextPage: 'Next page',
  lastPage: 'Last page',
  sortBy: (column) => `Sort by ${column}`,
  empty: 'No results.',
};

/** Right-aligns a column marked `meta.align: 'right'` (amounts). */
export function alignClass(meta?: { align?: 'right' }): string | undefined {
  return meta?.align === 'right' ? 'text-right' : undefined;
}
