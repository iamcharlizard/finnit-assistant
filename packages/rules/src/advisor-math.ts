/**
 * Small numeric and calendar helpers for the advisor's rules. Days are
 * `YYYY-MM-DD` strings and months `YYYY-MM`: no clock, no time zones.
 */

/** Rounded to cents (never `-0`). */
export function cents(amount: number): number {
  return Math.round(amount * 100) / 100 || 0;
}

/** Rounded to one decimal (never `-0`). */
export function round1(value: number): number {
  return Math.round(value * 10) / 10 || 0;
}

export function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

/**
 * Piecewise-linear value of `x` over `points` (sorted by x ascending),
 * flat beyond the first and the last point.
 */
export function interpolate(
  x: number,
  points: readonly (readonly [number, number])[],
): number {
  const first = points[0];
  const last = points[points.length - 1];
  if (!first || !last) return 0;
  if (x <= first[0]) return first[1];
  if (x >= last[0]) return last[1];
  for (let i = 1; i < points.length; i++) {
    const [x1, y1] = points[i]!;
    const [x0, y0] = points[i - 1]!;
    if (x <= x1) return y0 + ((y1 - y0) * (x - x0)) / (x1 - x0);
  }
  return last[1];
}

const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;

export function isDay(value: unknown): value is string {
  return typeof value === 'string' && DAY_RE.test(value);
}

/** `YYYY-MM` of a `YYYY-MM-DD` day. */
export function monthOf(day: string): string {
  return day.slice(0, 7);
}

/** `YYYY-MM` shifted by `count` months. */
export function addMonthsTo(month: string, count: number): string {
  const [year, m] = month.split('-').map(Number) as [number, number];
  const index = year * 12 + (m - 1) + count;
  const y = Math.floor(index / 12);
  return `${String(y).padStart(4, '0')}-${String((index % 12) + 1).padStart(2, '0')}`;
}

/** Months from `from` to `to` (`YYYY-MM`), negative when `to` is earlier. */
export function monthDiff(from: string, to: string): number {
  const [fy, fm] = from.split('-').map(Number) as [number, number];
  const [ty, tm] = to.split('-').map(Number) as [number, number];
  return (ty - fy) * 12 + (tm - fm);
}

/** `YYYY-MM-DD` shifted by `count` days. */
export function addDaysTo(day: string, count: number): string {
  const date = new Date(`${day}T00:00:00.000Z`);
  date.setUTCDate(date.getUTCDate() + count);
  return date.toISOString().slice(0, 10);
}

/** Whole days from `from` to `to`, negative when `to` is earlier. */
export function dayDiff(from: string, to: string): number {
  const a = Date.parse(`${from}T00:00:00.000Z`);
  const b = Date.parse(`${to}T00:00:00.000Z`);
  return Math.round((b - a) / 86_400_000);
}
