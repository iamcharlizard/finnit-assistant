import * as React from 'react';

import { cn } from '../../lib/utils';

/** Series names with their color (identity is never color alone: names show). */
export function ChartLegend({
  series,
  dashed,
}: {
  series: { key: string; label: string; color: string }[];
  /** Keys drawn dashed in the chart. */
  dashed?: string[];
}) {
  if (series.length < 2) return null;
  return (
    <ul className="flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-on-surface-variant">
      {series.map((s) => (
        <li key={s.key} className="flex items-center gap-1.5">
          <svg aria-hidden width="16" height="4">
            <line
              x1="0"
              y1="2"
              x2="16"
              y2="2"
              stroke={s.color}
              strokeWidth="3"
              strokeLinecap="round"
              strokeDasharray={dashed?.includes(s.key) ? '3 3' : undefined}
            />
          </svg>
          {s.label}
        </li>
      ))}
    </ul>
  );
}

/** A small card next to a hovered or focused mark. */
export function ChartTooltip({
  title,
  rows,
  className,
  style,
}: {
  title: string;
  rows: { key: string; label: string; value: string; color?: string }[];
  className?: string;
  style?: React.CSSProperties;
}) {
  return (
    <div
      role="status"
      style={style}
      className={cn(
        'pointer-events-none absolute z-10 flex w-max max-w-[14rem] flex-col gap-0.5 rounded-input border border-outline bg-surface px-3 py-2 text-xs shadow-md',
        className,
      )}
    >
      <span className="font-bold text-on-background">{title}</span>
      {rows.map((row) => (
        <span key={row.key} className="flex items-center gap-1.5">
          {row.color ? (
            <span
              aria-hidden
              className="size-2 shrink-0 rounded-full"
              style={{ background: row.color }}
            />
          ) : null}
          <span className="flex-1 text-on-surface-variant">{row.label}</span>
          <span className="font-medium text-on-background tabular-nums">
            {row.value}
          </span>
        </span>
      ))}
    </div>
  );
}

/** The chart's numbers as a table, folded under a "see table" toggle. */
export function ChartDataTable({
  summary,
  columns,
  rows,
}: {
  summary: string;
  columns: string[];
  rows: { key: string; cells: string[] }[];
}) {
  return (
    <details className="text-xs">
      <summary className="cursor-pointer font-medium text-on-surface-variant hover:text-on-background">
        {summary}
      </summary>
      <div className="mt-2 max-h-64 overflow-auto">
        <table className="w-full text-left tabular-nums">
          <thead>
            <tr className="text-on-surface-variant">
              {columns.map((column, i) => (
                <th
                  key={`${column}-${i}`}
                  scope="col"
                  className={cn('py-1 pr-3 font-medium', i > 0 && 'text-right')}
                >
                  {column}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.key} className="border-t border-outline">
                {row.cells.map((cell, i) => (
                  <td
                    key={`${columns[i]}-${i}`}
                    className={cn(
                      'py-1 pr-3 text-on-background',
                      i > 0 && 'text-right',
                    )}
                  >
                    {cell}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </details>
  );
}

/** Y axis labels positioned on the plot's percentages. */
export function YAxis({
  ticks,
  format,
  height,
}: {
  ticks: { value: number; y: number }[];
  format: (n: number) => string;
  height: number;
}) {
  return (
    <div aria-hidden className="relative w-12 shrink-0" style={{ height }}>
      {ticks.map((tick) => (
        <span
          key={`${tick.y}-${tick.value}`}
          className="absolute right-0 -translate-y-1/2 text-[10px] whitespace-nowrap text-on-surface-variant tabular-nums"
          style={{ top: `${tick.y}%` }}
        >
          {format(tick.value)}
        </span>
      ))}
    </div>
  );
}
