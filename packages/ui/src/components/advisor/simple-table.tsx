import * as React from 'react';

import { cn } from '../../lib/utils';
import { TONE_TEXT, type Tone } from './tone';

interface SimpleTableColumn {
  key: string;
  label: string;
  align?: 'left' | 'right';
}

interface SimpleTableRow {
  id: string;
  cells: Record<string, string>;
  /** Colors the row's right-aligned figures. */
  tone?: Tone;
}

interface SimpleTableProps {
  columns: SimpleTableColumn[];
  rows: SimpleTableRow[];
  /** A last row in bold (sums). */
  totals?: Record<string, string>;
  /** Show only the first rows (the rest go to a full view). */
  maxRows?: number;
  className?: string;
  /** Accessible caption (the block's title). */
  caption?: string;
}

/**
 * A small read-only table for the chat: already formatted cells, amounts to
 * the right, scrolls sideways when the columns don't fit.
 */
function SimpleTable({
  columns,
  rows,
  totals,
  maxRows,
  className,
  caption,
}: SimpleTableProps) {
  const shown = maxRows !== undefined ? rows.slice(0, maxRows) : rows;
  const align = (c: SimpleTableColumn) =>
    c.align === 'right' ? 'text-right' : 'text-left';
  return (
    <div className={cn('-mx-1 overflow-x-auto px-1', className)}>
      <table className="w-full border-collapse text-[13px] tabular-nums">
        {caption ? <caption className="sr-only">{caption}</caption> : null}
        <thead>
          <tr className="border-b border-outline text-on-surface-variant">
            {columns.map((c) => (
              <th
                key={c.key}
                scope="col"
                className={cn(
                  'px-2 py-1.5 text-[11px] font-medium whitespace-nowrap first:pl-0 last:pr-0',
                  align(c),
                )}
              >
                {c.label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {shown.map((row) => (
            <tr key={row.id} className="border-b border-outline/60 last:border-0">
              {columns.map((c, i) => {
                const Cell = i === 0 ? 'th' : 'td';
                return (
                  <Cell
                    key={c.key}
                    {...(i === 0 ? { scope: 'row' } : {})}
                    className={cn(
                      'px-2 py-1.5 align-top font-normal first:pl-0 last:pr-0',
                      align(c),
                      c.align === 'right'
                        ? cn('whitespace-nowrap', TONE_TEXT[row.tone ?? 'neutral'])
                        : 'text-on-background',
                    )}
                  >
                    {row.cells[c.key] ?? ''}
                  </Cell>
                );
              })}
            </tr>
          ))}
        </tbody>
        {totals ? (
          <tfoot>
            <tr className="border-t border-outline font-bold text-on-background">
              {columns.map((c) => (
                <td
                  key={c.key}
                  className={cn(
                    'px-2 py-1.5 whitespace-nowrap first:pl-0 last:pr-0',
                    align(c),
                  )}
                >
                  {totals[c.key] ?? ''}
                </td>
              ))}
            </tr>
          </tfoot>
        ) : null}
      </table>
    </div>
  );
}

export {
  SimpleTable,
  type SimpleTableProps,
  type SimpleTableColumn,
  type SimpleTableRow,
};
