import { USER_FIELDS } from '@finnit/rules/sync-fields';

import type { Conflict, RowData } from './types';

export type ConflictKind = 'edited-both' | 'deleted-there' | 'deleted-here';

/** A field that differs between the two versions of a conflict. */
export interface ConflictField {
  field: string;
  mine: unknown;
  server: unknown;
}

const same = (a: unknown, b: unknown) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);

/** What kind of conflict it is: both edited, or one side deleted it. */
export function conflictKind(conflict: Conflict): ConflictKind {
  if (conflict.server === null) return 'deleted-there';
  if (conflict.mine === null) return 'deleted-here';
  return 'edited-both';
}

/**
 * The user's fields that differ between this device's version and the
 * other one (what the chooser shows side by side). For a deletion, the
 * remaining version's fields that changed since the base.
 */
export function conflictFields(conflict: Conflict): ConflictField[] {
  const fields = USER_FIELDS[conflict.entity] ?? Object.keys({ ...conflict.mine, ...conflict.server });
  const mine: RowData = conflict.mine ?? {};
  const server: RowData = conflict.server ?? {};
  const base: RowData = conflict.base ?? {};
  return fields
    .filter((field) =>
      conflict.mine && conflict.server
        ? !same(mine[field], server[field])
        : !same((conflict.mine ? mine : server)[field], base[field]),
    )
    .map((field) => ({ field, mine: mine[field] ?? null, server: server[field] ?? null }));
}
