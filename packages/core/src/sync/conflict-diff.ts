import { USER_FIELDS } from '@finnit/rules/sync-fields';

/**
 * What differs between an edit the web tried to save and the row as it is
 * now (after STALE_VERSION): the fields the edit sent whose value is
 * different on the server. Values compare loosely, as the API stores them
 * (decimals as strings, dates as ISO date-times).
 */

export interface ConflictRow {
  field: string;
  mine: unknown;
  current: unknown;
}

const DAY = /^\d{4}-\d{2}-\d{2}$/;
const ISO = /^\d{4}-\d{2}-\d{2}T/;

/** One value as comparable: null for empty, numbers from numeric strings, days from date-times. */
export function normalizeValue(value: unknown, like?: unknown): unknown {
  if (value === undefined || value === null || value === '') return null;
  if (typeof value === 'string') {
    if (
      ISO.test(value) &&
      (typeof like !== 'string' || DAY.test(like) || ISO.test(like))
    ) {
      return typeof like === 'string' && DAY.test(like)
        ? value.slice(0, 10)
        : value;
    }
    if (
      typeof like === 'number' &&
      value.trim() !== '' &&
      !Number.isNaN(Number(value))
    )
      return Number(value);
    return value.trim();
  }
  if (typeof value === 'object') return JSON.stringify(value);
  return value;
}

export function conflictRows(
  mine: Record<string, unknown>,
  current: Record<string, unknown> | null,
): ConflictRow[] {
  if (!current) return [];
  const rows: ConflictRow[] = [];
  for (const [field, value] of Object.entries(mine)) {
    if (value === undefined || !(field in current)) continue;
    const a = normalizeValue(value, value);
    const b = normalizeValue(current[field], value);
    if (JSON.stringify(a) !== JSON.stringify(b))
      rows.push({ field, mine: value, current: current[field] });
  }
  return rows;
}

/**
 * The fields a user edits that changed between what the page showed
 * (`before`, the loaded object or the row read when the dialog opened) and
 * the row now. Only fields `before` has are compared. Empty: the row only
 * moved by something derived (a balance, a goal's saved amount, a status a
 * job set), not by someone's edit, so a save can go on.
 */
export function editedSince(
  entity: string,
  before: Record<string, unknown>,
  now: Record<string, unknown>,
): string[] {
  const fields = USER_FIELDS[entity] ?? [];
  return fields.filter((field) => {
    if (!(field in before) || !(field in now)) return false;
    const was = before[field];
    const a = normalizeValue(was, was);
    const b = normalizeValue(now[field], was);
    return JSON.stringify(a) !== JSON.stringify(b);
  });
}
