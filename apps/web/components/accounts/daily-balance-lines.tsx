'use client';

import type { ChartGeometry } from '@finnit/core/simulator/chart';

export interface ChartSeries {
  key: string;
  label: string;
  /** A `--chart-N` slot, in the fixed order (never a status color). */
  color: string;
  /** One per day. */
  values: number[];
  /** Formatted values. */
  amounts: string[];
}

/**
 * The daily balance chart's drawing: shaded days before the history is
 * complete, grid, zero line, one line per series, the chosen day and the
 * day under the pointer (x in 0–100).
 */
export function DailyBalanceLines({
  geometry,
  series,
  shadeTo,
  selectedX,
  activeX,
}: {
  geometry: ChartGeometry;
  series: ChartSeries[];
  shadeTo: number;
  selectedX: number | null;
  activeX: number | null;
}) {
  return (
    <svg
      viewBox="0 0 100 100"
      preserveAspectRatio="none"
      aria-hidden
      className="absolute inset-0 size-full overflow-visible"
    >
      {shadeTo > 0 ? (
        <rect
          x="0"
          y="0"
          width={shadeTo}
          height="100"
          fill="var(--on-surface-variant)"
          fillOpacity="0.08"
        />
      ) : null}
      {geometry.ticks.map((tick) => (
        <line
          key={tick.y}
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
      {geometry.zeroY !== null ? (
        <line
          x1="0"
          x2="100"
          y1={geometry.zeroY}
          y2={geometry.zeroY}
          stroke="var(--on-surface-variant)"
          strokeOpacity="0.6"
          strokeWidth="1"
          strokeDasharray="2 3"
          vectorEffect="non-scaling-stroke"
        />
      ) : null}
      {series.map((s, i) => (
        <path
          key={s.key}
          d={geometry.paths[i]}
          fill="none"
          stroke={s.color}
          strokeWidth="2"
          strokeLinejoin="round"
          strokeLinecap="round"
          vectorEffect="non-scaling-stroke"
        />
      ))}
      {selectedX !== null ? (
        <line
          x1={selectedX}
          x2={selectedX}
          y1="0"
          y2="100"
          stroke="var(--highlight)"
          strokeWidth="1.5"
          vectorEffect="non-scaling-stroke"
        />
      ) : null}
      {activeX !== null ? (
        <line
          x1={activeX}
          x2={activeX}
          y1="0"
          y2="100"
          stroke="var(--on-surface-variant)"
          strokeOpacity="0.5"
          strokeWidth="1"
          vectorEffect="non-scaling-stroke"
        />
      ) : null}
    </svg>
  );
}

/**
 * One dot per series on a day: the chosen day's (highlight color) or the one
 * under the pointer (each series' color).
 */
export function DailyBalanceMarkers({
  geometry,
  series,
  index,
  x,
  selected = false,
}: {
  geometry: ChartGeometry;
  series: ChartSeries[];
  index: number;
  x: number;
  selected?: boolean;
}) {
  return series.map((s, i) => (
    <span
      key={s.key}
      aria-hidden
      className={
        selected
          ? 'absolute size-3 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-surface bg-highlight'
          : 'absolute size-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-surface'
      }
      style={{
        left: `${x}%`,
        top: `${geometry.ys[i]![index]}%`,
        backgroundColor: selected ? undefined : s.color,
      }}
    />
  ));
}
