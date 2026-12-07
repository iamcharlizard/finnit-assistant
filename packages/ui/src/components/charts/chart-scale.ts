/**
 * Geometry of the shared charts in a 0–100 box (the SVG stretches it; HTML
 * labels are positioned with the same percentages).
 */

/** Room above and below the marks, in % of the box. */
const PAD = 6;

const round = (n: number) => Math.round(n * 100) / 100;

export interface YScale {
  min: number;
  max: number;
  /** y (0 top – 100 bottom) of a value. */
  y: (value: number) => number;
  /** y of zero when it's inside the range, else null. */
  zeroY: number | null;
  /** Axis values, top to bottom. */
  ticks: { value: number; y: number }[];
}

/** A y-scale over `values`; `includeZero` keeps zero inside (bars). */
export function yScale(values: number[], includeZero = false): YScale {
  const finite = values.filter(Number.isFinite);
  let min = finite.length ? Math.min(...finite) : 0;
  let max = finite.length ? Math.max(...finite) : 1;
  if (includeZero) {
    min = Math.min(0, min);
    max = Math.max(0, max);
  }
  if (min === max) {
    const spread = Math.abs(min) * 0.1 || 1;
    if (includeZero && min === 0) max = 1;
    else {
      min -= spread;
      max += spread;
    }
  }
  const pad = includeZero ? 0 : PAD;
  const span = max - min;
  const y = (v: number) => round(pad + (1 - (v - min) / span) * (100 - 2 * pad));
  const tickValues = includeZero
    ? [max, ...(min < 0 && max > 0 ? [0] : []), min].filter(
        (v, i, list) => list.indexOf(v) === i,
      )
    : [max, (min + max) / 2, min];
  return {
    min,
    max,
    y,
    zeroY: min <= 0 && max >= 0 ? y(0) : null,
    ticks: tickValues.map((value) => ({ value, y: y(value) })),
  };
}

export interface LineSeriesInput {
  points: { x: string; y: number }[];
}

export interface LineGeometry {
  /** Every x of every series, sorted (ISO days and months sort as text). */
  xs: string[];
  /** Position of each x, 0–100. */
  positions: number[];
  /** Value of each series at each x (null where it has none). */
  values: (number | null)[][];
  /** One SVG path per series; a gap starts a new segment. */
  paths: string[];
  scale: YScale;
}

export function lineGeometry(series: LineSeriesInput[]): LineGeometry {
  const xs = [...new Set(series.flatMap((s) => s.points.map((p) => p.x)))].sort();
  const count = xs.length;
  const positions = xs.map((_, i) =>
    round(count > 1 ? (i / (count - 1)) * 100 : 50),
  );
  const values = series.map((s) => {
    const byX = new Map(s.points.map((p) => [p.x, p.y]));
    return xs.map((x) => {
      const v = byX.get(x);
      return v !== undefined && Number.isFinite(v) ? v : null;
    });
  });
  const scale = yScale(values.flat().filter((v): v is number => v !== null));
  const paths = values.map((list) => {
    let d = '';
    let open = false;
    list.forEach((v, i) => {
      if (v === null) {
        open = false;
        return;
      }
      d += `${open ? 'L' : 'M'}${positions[i]},${scale.y(v)} `;
      open = true;
    });
    return d.trim();
  });
  return { xs, positions, values, paths, scale };
}

/** Index of the x under a pointer at `fraction` (0–1) of the width. */
export function indexAt(fraction: number, count: number): number {
  if (count <= 1) return 0;
  const clamped = Math.min(1, Math.max(0, fraction));
  return Math.round(clamped * (count - 1));
}

/** Which x labels to show: all when they fit, else evenly spaced, with first and last. */
export function labeledIndexes(count: number, maxLabels: number): number[] {
  if (count <= 0) return [];
  if (count <= maxLabels) return Array.from({ length: count }, (_, i) => i);
  const step = Math.ceil((count - 1) / (maxLabels - 1));
  const indexes: number[] = [];
  for (let i = 0; i < count - 1; i += step) indexes.push(i);
  if (count - 1 - indexes.at(-1)! < step / 2) indexes.pop();
  indexes.push(count - 1);
  return indexes;
}

export interface BarSegment {
  key: string;
  value: number;
  /** Top edge and height, in % of the plot (0 = top). */
  top: number;
  height: number;
}

/**
 * Segments of one bar group: stacked (positives up from zero, negatives
 * down) or side by side (one per series, each from zero).
 */
export function barSegments(
  values: Record<string, number>,
  keys: string[],
  scale: YScale,
  stacked: boolean,
): BarSegment[] {
  const zero = scale.y(0);
  let up = 0;
  let down = 0;
  return keys.map((key) => {
    const raw = values[key];
    const value = typeof raw === 'number' && Number.isFinite(raw) ? raw : 0;
    let from = 0;
    if (stacked) {
      from = value >= 0 ? up : down;
      if (value >= 0) up += value;
      else down += value;
    }
    const a = from === 0 ? zero : scale.y(from);
    const b = scale.y(from + value);
    return {
      key,
      value,
      top: Math.min(a, b),
      height: Math.abs(b - a),
    };
  });
}

/** Values the y-scale of a bar chart must cover (stack totals when stacked). */
export function barExtent(
  points: { values: Record<string, number> }[],
  keys: string[],
  stacked: boolean,
): number[] {
  return points.flatMap((p) => {
    const vals = keys.map((k) => {
      const v = p.values[k];
      return typeof v === 'number' && Number.isFinite(v) ? v : 0;
    });
    if (!stacked) return vals;
    const pos = vals.filter((v) => v > 0).reduce((a, b) => a + b, 0);
    const neg = vals.filter((v) => v < 0).reduce((a, b) => a + b, 0);
    return [pos, neg];
  });
}
