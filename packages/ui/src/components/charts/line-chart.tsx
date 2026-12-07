'use client';

import * as React from 'react';

import { cn } from '../../lib/utils';
import {
  ChartDataTable,
  ChartLegend,
  ChartTooltip,
  YAxis,
} from './chart-parts';
import { indexAt, labeledIndexes, lineGeometry } from './chart-scale';

interface LineChartSeries {
  key: string;
  label: string;
  /** A chart token, e.g. 'var(--chart-1)'. */
  color: string;
  points: { x: string; y: number }[];
}

interface LineChartProps {
  series: LineChartSeries[];
  formatX: (x: string) => string;
  formatY: (n: number) => string;
  /** Draws zero as a dashed line and tints what's below it. */
  zeroLine?: boolean;
  /** Vertical marks at some x ("Hoy", "Sin deudas"). */
  markers?: { x: string; label: string }[];
  /** Plot height in px (default 224). */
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
 * Lines over time on one y-scale (balance projection, debt payoff). Hover,
 * touch or the arrow keys show the values at one x; the numbers are also a
 * table under the chart.
 */
function LineChart({
  series,
  formatX,
  formatY,
  zeroLine = false,
  markers = [],
  height = 224,
  className,
  title = 'Chart',
  seeTableLabel = 'See as table',
  masked = false,
}: LineChartProps) {
  const plotRef = React.useRef<HTMLDivElement>(null);
  const [active, setActive] = React.useState<number | null>(null);
  const geometry = React.useMemo(() => lineGeometry(series), [series]);
  const { xs, positions, values, paths, scale } = geometry;
  const count = xs.length;
  const index = active !== null && active < count ? active : null;
  const shown = labeledIndexes(count, 6);
  const shownNarrow = new Set(labeledIndexes(count, 3));
  const zeroY = zeroLine ? scale.zeroY : null;

  function pointAt(clientX: number) {
    const box = plotRef.current?.getBoundingClientRect();
    if (!box || box.width === 0) return;
    setActive(indexAt((clientX - box.left) / box.width, count));
  }

  function onKeyDown(event: React.KeyboardEvent) {
    if (event.key === 'ArrowRight' || event.key === 'ArrowLeft') {
      event.preventDefault();
      const delta = event.key === 'ArrowRight' ? 1 : -1;
      setActive((current) =>
        Math.min(
          count - 1,
          Math.max(0, (current ?? (delta > 0 ? -1 : count)) + delta),
        ),
      );
    } else if (event.key === 'Escape') {
      setActive(null);
    }
  }

  const summary = series
    .map((s) => {
      const first = s.points[0];
      const last = s.points[s.points.length - 1];
      return first && last && !masked
        ? `${s.label}: ${formatX(first.x)} ${formatY(first.y)} → ${formatX(last.x)} ${formatY(last.y)}`
        : s.label;
    })
    .join('; ');
  const x = index !== null ? positions[index]! : 0;

  return (
    <figure className={cn('@container flex flex-col gap-3', className)}>
      <ChartLegend series={series} />
      <div className="flex gap-2">
        {masked ? null : (
          <YAxis ticks={scale.ticks} format={formatY} height={height} />
        )}
        <div className="flex min-w-0 flex-1 flex-col gap-1.5">
          <div
            ref={plotRef}
            role="img"
            tabIndex={0}
            aria-label={`${title}. ${summary}`}
            onPointerMove={(e) => pointAt(e.clientX)}
            onPointerDown={(e) => pointAt(e.clientX)}
            onPointerLeave={(e) => e.pointerType === 'mouse' && setActive(null)}
            onKeyDown={onKeyDown}
            onBlur={() => setActive(null)}
            className="relative touch-pan-y rounded-input outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"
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
                  strokeOpacity="0.5"
                  strokeWidth="1"
                  vectorEffect="non-scaling-stroke"
                />
              ))}
              {zeroY !== null ? (
                <>
                  <rect
                    x="0"
                    y={zeroY}
                    width="100"
                    height={100 - zeroY}
                    fill="var(--expense)"
                    fillOpacity="0.06"
                  />
                  <line
                    x1="0"
                    x2="100"
                    y1={zeroY}
                    y2={zeroY}
                    stroke="var(--expense)"
                    strokeOpacity="0.6"
                    strokeWidth="1"
                    strokeDasharray="2 3"
                    vectorEffect="non-scaling-stroke"
                  />
                </>
              ) : null}
              {markers.map((m) => {
                const i = xs.indexOf(m.x);
                if (i === -1) return null;
                return (
                  <line
                    key={`marker-${m.x}`}
                    x1={positions[i]}
                    x2={positions[i]}
                    y1="0"
                    y2="100"
                    stroke="var(--on-surface-variant)"
                    strokeOpacity="0.45"
                    strokeWidth="1"
                    strokeDasharray="3 3"
                    vectorEffect="non-scaling-stroke"
                  />
                );
              })}
              {series.map((s, i) => (
                <path
                  key={s.key}
                  d={paths[i]}
                  fill="none"
                  stroke={s.color}
                  strokeWidth="2.5"
                  strokeLinejoin="round"
                  strokeLinecap="round"
                  vectorEffect="non-scaling-stroke"
                />
              ))}
              {index !== null ? (
                <line
                  x1={x}
                  x2={x}
                  y1="0"
                  y2="100"
                  stroke="var(--on-surface-variant)"
                  strokeOpacity="0.5"
                  strokeWidth="1"
                  vectorEffect="non-scaling-stroke"
                />
              ) : null}
            </svg>

            {markers.map((m) => {
              const i = xs.indexOf(m.x);
              if (i === -1) return null;
              const left = positions[i]!;
              return (
                <span
                  key={`marker-label-${m.x}`}
                  aria-hidden
                  className="absolute top-0 rounded-sm bg-surface/80 px-1 text-[10px] font-medium whitespace-nowrap text-on-surface-variant"
                  style={
                    left > 70
                      ? { right: `${100 - left}%`, marginRight: 3 }
                      : { left: `${left}%`, marginLeft: 3 }
                  }
                >
                  {m.label}
                </span>
              );
            })}

            {index !== null ? (
              <>
                {series.map((s, si) => {
                  const v = values[si]![index];
                  if (v === null || v === undefined) return null;
                  return (
                    <span
                      key={s.key}
                      aria-hidden
                      className="absolute size-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-surface"
                      style={{
                        left: `${x}%`,
                        top: `${scale.y(v)}%`,
                        backgroundColor: s.color,
                      }}
                    />
                  );
                })}
                {masked ? null : (
                  <ChartTooltip
                    title={formatX(xs[index]!)}
                    className="top-1"
                    style={
                      x > 50
                        ? { right: `${100 - x}%`, marginRight: 8 }
                        : { left: `${x}%`, marginLeft: 8 }
                    }
                    rows={series.flatMap((s, si) => {
                      const v = values[si]![index];
                      return v === null || v === undefined
                        ? []
                        : [
                            {
                              key: s.key,
                              label: s.label,
                              value: formatY(v),
                              color: s.color,
                            },
                          ];
                    })}
                  />
                )}
              </>
            ) : null}
          </div>

          <div aria-hidden className="relative h-4">
            {shown.map((i) => (
              <span
                key={xs[i]}
                className={cn(
                  'absolute top-0 text-[10px] whitespace-nowrap text-on-surface-variant',
                  !shownNarrow.has(i) && 'hidden @md:block',
                )}
                style={{
                  left: `${positions[i]}%`,
                  transform:
                    count === 1
                      ? 'translateX(-50%)'
                      : i === 0
                        ? 'none'
                        : i === count - 1
                          ? 'translateX(-100%)'
                          : 'translateX(-50%)',
                }}
              >
                {formatX(xs[i]!)}
              </span>
            ))}
          </div>
        </div>
      </div>
      {masked ? null : (
        <ChartDataTable
          summary={seeTableLabel}
          columns={['', ...series.map((s) => s.label)]}
          rows={xs.map((xValue, i) => ({
            key: xValue,
            cells: [
              formatX(xValue),
              ...series.map((_, si) => {
                const v = values[si]![i];
                return v === null || v === undefined ? '—' : formatY(v);
              }),
            ],
          }))}
        />
      )}
    </figure>
  );
}

export { LineChart, type LineChartProps, type LineChartSeries };
