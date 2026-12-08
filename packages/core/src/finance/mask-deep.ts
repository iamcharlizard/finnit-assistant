import { maskMoneyText } from './mask';

/**
 * A view with every amount written in its text masked ("Ocultar montos"),
 * however deep: rows inside groups, a card period inside an account card,
 * the hints that quote an amount. Only plain objects and arrays are walked;
 * numbers, raw form values ("4000.00", no currency symbol), ids and dates
 * stay, so forms opened from the view keep the real values and charts are
 * left out by the screen (or by the view's own mask).
 */
export function maskLabelsDeep<T>(value: T): T {
  return walk(value) as T;
}

function walk(value: unknown): unknown {
  if (typeof value === 'string') return maskMoneyText(value);
  if (Array.isArray(value)) return value.map(walk);
  if (!isPlainObject(value)) return value;
  const out: Record<string, unknown> = {};
  for (const [key, item] of Object.entries(value)) out[key] = walk(item);
  return out;
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  if (value === null || typeof value !== 'object') return false;
  const proto = Object.getPrototypeOf(value) as unknown;
  return proto === Object.prototype || proto === null;
}
