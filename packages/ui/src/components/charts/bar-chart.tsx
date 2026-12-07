'use client';

import * as React from 'react';

import { cn } from '../../lib/utils';
import {
  ChartDataTable,
  ChartLegend,
  ChartTooltip,
  YAxis,
} from './chart-parts';
import { barExtent, barSegments, yScale } from './chart-scale';

interface BarChartPoint {
  key: string;
  label: string;
  values: Record<string, number>;
}

interface BarChartSeries {
  key: string;
  label: string;
  /** A chart token, e.g. 'var(--chart-1)'. */
  color: string;
}

interface BarChartProps {
  points: BarChartPoint[];
  series: BarChartSeries[];
  /** Stacks the series in one bar; otherwise they stand side by side. */
  stacked?: boolean;
  formatY: (n: number) => string;
  /** Plot height in px (default 208). */
  height?: number;
  className?: string;
  /** Accessible name of the chart (its title). */
  title?: string;
  /** The "see as table" toggle's text. */
  seeTableLabel?: string;
  /**
   * Amounts hidden ("Ocultar montos"): no y-axis labels, tooltip values or
   * table, only the shape.
   */
  masked?: boolean;
}

/**
 * Bars by category or month, one or several series (stacked or side by
 * side), negatives below zero. Hovering or focusing a group shows its
 * values; the numbers are also a table.
 */
function BarChart({
  points,
  series,
  stacked = false,
  formatY,
  height = 208,
  className,
  title = 'Chart',
  seeTableLabel = 'See as table',
  masked = false,
}: BarChartProps) {
  const [active, setActive] = React.useState<string | null>(null);
  const keys = series.map((s) => s.key);
  const scale = React.useMemo(
    () =>
      yScale(
        barExtent(
          points,
          series.map((s) => s.key),
          stacked,
        ),
        true,
      ),
    [points, series, stacked],
  );
  const zero = scale.zeroY ?? 100;
  const valueOf = (p: BarChartPoint, key: string) => {
    const v = p.values[key];
    return typeof v === 'number' && Number.isFinite(v) ? v : 0;
  };
  const groupLabel = (p: BarChartPoint) =>
    masked
      ? p.label
      : `${p.label}: ${series.map((s) => `${series.length > 1 ? `${s.label} ` : ''}${formatY(valueOf(p, s.key))}`).join(', ')}`;
  const activeIndex = points.findIndex((p) => p.key === active);

  return (
    <figure className={cn('@container flex flex-col gap-3', className)}>
      <ChartLegend series={series} />
      <div className="flex gap-2">
        {masked ? null : (
          <YAxis ticks={scale.ticks} format={formatY} height={height} />
        )}
        <div className="flex min-w-0 flex-1 flex-col gap-1.5">
          <div
            role="img"
            aria-label={`${title}. ${points.map(groupLabel).join('; ')}`}
            className="relative"
            style={{ height }}
          >
            <svg
              viewBox="0 0 100 100"
              preserveAspectRatio="none"
              aria-hidden
              className="absolute inset-0 size-full overflow-visible"
            >
              {scale.ticks.map((tick) => (
                <line
                  key={`${tick.y}`}
                  x1="0"
                  x2="100"
                  y1={tick.y}
                  y2={tick.y}
                  stroke="var(--outline)"
                  strokeOpacity={tick.value === 0 ? 1 : 0.5}
                  strokeWidth="1"
                  vectorEffect="non-scaling-stroke"
                />
              ))}
            </svg>
            <ul
              className="absolute inset-0 flex gap-1.5"
              onPointerLeave={() => setActive(null)}
            >
              {points.map((point) => {
                const segments = barSegments(
                  point.values,
                  keys,
                  scale,
                  stacked,
                );
                return (
                  <li
                    key={point.key}
                    tabIndex={0}
                    aria-label={groupLabel(point)}
                    onPointerEnter={() => setActive(point.key)}
                    onFocus={() => setActive(point.key)}
                    onBlur={() => setActive(null)}
                    className={cn(
                      'relative flex h-full min-w-0 flex-1 justify-center gap-[2px] rounded-sm outline-none focus-visible:ring-2 focus-visible:ring-ring/50',
                      active === point.key && 'bg-track/60',
                    )}
                  >
                    {stacked ? (
                      <span className="relative h-full w-full max-w-10">
                        {segments.map((s) => (
                          <Bar
                            key={s.key}
                            top={s.top}
                            height={s.height}
                            color={series.find((x) => x.key === s.key)!.color}
                            negative={s.value < 0}
                          />
                        ))}
                      </span>
                    ) : (
                      segments.map((s) => (
                        <span
                          key={s.key}
                          className="relative h-full w-full max-w-6"
                        >
                          <Bar
                            top={s.top}
                            height={s.height}
                            color={series.find((x) => x.key === s.key)!.color}
                            negative={s.value < 0}
                          />
                        </span>
                      ))
                    )}
                  </li>
                );
              })}
            </ul>
            {activeIndex !== -1 && !masked ? (
              <ChartTooltip
                title={points[activeIndex]!.label}
                style={{
                  top: `${Math.max(0, zero - 40)}%`,
                  ...(activeIndex >= points.length / 2
                    ? {
                        right: `${((points.length - activeIndex) / points.length) * 100}%`,
                        marginRight: 6,
                      }
                    : {
                        left: `${((activeIndex + 1) / points.length) * 100}%`,
                        marginLeft: 6,
                      }),
                }}
                rows={series.map((s) => ({
                  key: s.key,
                  label: s.label,
                  value: formatY(valueOf(points[activeIndex]!, s.key)),
                  color: s.color,
                }))}
              />
            ) : null}
          </div>
          <ul aria-hidden className="flex gap-1.5">
            {points.map((point) => (
              <li
                key={point.key}
                className="min-w-0 flex-1 truncate text-center text-[10px] text-on-surface-variant"
              >
                {point.label}
              </li>
            ))}
          </ul>
        </div>
      </div>
      {masked ? null : (
        <ChartDataTable
          summary={seeTableLabel}
          columns={['', ...series.map((s) => s.label)]}
          rows={points.map((p) => ({
            key: p.key,
            cells: [p.label, ...series.map((s) => formatY(valueOf(p, s.key)))],
          }))}
        />
      )}
    </figure>
  );
}

function Bar({
  top,
  height,
  color,
  negative,
}: {
  top: number;
  height: number;
  color: string;
  negative: boolean;
}) {
  if (height <= 0) return null;
  return (
    <span
      aria-hidden
      className={cn(
        'absolute inset-x-0',
        negative ? 'rounded-b-[3px]' : 'rounded-t-[3px]',
      )}
      style={{
        top: `${top}%`,
        height: `max(${height}%, 2px)`,
        background: color,
      }}
    />
  );
}

export { BarChart, type BarChartProps, type BarChartPoint, type BarChartSeries };
