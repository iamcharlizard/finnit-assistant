'use client';

import * as React from 'react';
import { useRouter } from 'next/navigation';

import type { GqlRunner } from '@finnit/core/graphql/request';
import { editedSince } from '@finnit/core/sync/conflict-diff';

import { useConflictAsk } from '@/components/conflicts/conflict-provider';
import { GraphqlRequestError, gql } from '@/lib/graphql/client';

const SYNC_ROW_QUERY = `query SyncRow($entity: String!, $id: ID!) { syncRow(entity: $entity, id: $id) { version data } }`;

type Row = { version: number; data: Record<string, unknown> } | null;

/** The save was not made: the user chose the newer version (the page reloads it). */
export class ConflictReloaded extends Error {
  constructor() {
    super('Kept the newer version');
    this.name = 'ConflictReloaded';
  }
}

export const isConflictReloaded = (error: unknown) =>
  error instanceof ConflictReloaded;

const isConflict = (error: unknown) =>
  error instanceof GraphqlRequestError &&
  (error.code === 'STALE_VERSION' || error.code === 'DELETED');

const isMutation = (query: string) => query.trimStart().startsWith('mutation');

/**
 * Keeps an edit from overwriting what another device saved meanwhile.
 *
 * The version is the one the page loaded with (`known`: what the form
 * shows was read then), or, when the page doesn't have it, the one read
 * when the dialog opens (and, if that hasn't come back yet, when saving).
 * The save sends it (`expectedVersion`) on the mutation of that row. When
 * it changed, the user sees their values against the current ones and
 * keeps theirs (saved again on the new version) or the current ones
 * (`ConflictReloaded` is thrown and the page reloads).
 *
 * Other mutations in the same action that change the row themselves (a new
 * automatic name gives the movement its alias) don't count as "someone
 * else": after each one the version is read again, unless the row had
 * already moved before it (that change wasn't this action's).
 *
 * A newer version where only derived fields moved (a balance, a goal's
 * saved amount, a status a job set) is no one's edit: the save goes on, on
 * the new version, without asking. `loaded` is the row the page showed
 * (its field names as the API's columns: name, targetAmount…), to tell.
 *
 * `entity` is the API's table name ("RecurringExpense", "Goal"…).
 */
export function useConflictGuard(
  entity: string,
  id: string | null | undefined,
  known?: number | null,
  loaded?: Record<string, unknown> | null,
) {
  const ask = useConflictAsk();
  const router = useRouter();
  const version = React.useRef<number | null>(known ?? null);
  /** What the form was filled from: the page's row, or the row read at the version used. */
  const seen = React.useRef<Record<string, unknown> | null>(loaded ?? null);
  // Read at save time: confirm callbacks are often made before the id is set.
  const current = React.useRef(id);
  React.useEffect(() => {
    current.current = id;
  });

  const read = React.useCallback(
    async (rowId: string | null | undefined): Promise<Row> => {
      if (!rowId) return null;
      try {
        return (
          await gql<{ syncRow: Row }>(SYNC_ROW_QUERY, { entity, id: rowId })
        ).syncRow;
      } catch {
        return null;
      }
    },
    [entity],
  );

  React.useEffect(() => {
    let cancelled = false;
    const page = known !== undefined && known !== null;
    version.current = page ? known : null;
    void read(id).then((row) => {
      if (cancelled || !row) return;
      // The row as the form shows it: read now when it's still the page's version.
      if (!page && version.current === null) version.current = row.version;
      if (row.version === version.current) seen.current = row.data;
    });
    return () => {
      cancelled = true;
    };
  }, [read, id, known]);

  /** Takes the row as it is now as the save's starting point. */
  const adopt = (row: Row) => {
    if (!row) return;
    version.current = row.version;
    seen.current = row.data;
  };

  /**
   * Runs a step of the save that changes the row on its own (outside the
   * guarded mutation): its change is the action's, so the version is read
   * again after it, unless the row had already moved before.
   */
  const own = React.useCallback(
    async <T>(work: () => Promise<T>): Promise<T> => {
      const rowId = current.current;
      if (!rowId) return work();
      if (version.current === null)
        version.current = (await read(rowId))?.version ?? null;
      const before = (await read(rowId))?.version ?? null;
      const result = await work();
      if (before !== null && before === version.current)
        adopt(await read(rowId));
      return result;
    },
    [read],
  );

  const guard = React.useCallback(
    async <T>(action: (run: GqlRunner) => Promise<T>): Promise<T> => {
      const rowId = current.current;
      // Saving before the version came back: read it now.
      if (rowId && version.current === null) {
        version.current = (await read(rowId))?.version ?? null;
      }
      let quietRetries = 0;
      for (;;) {
        let sent: Record<string, unknown> | null = null;
        let versioned = false;
        const run: GqlRunner = async <R>(
          query: string,
          variables: Record<string, unknown> = {},
        ) => {
          // The row's id as an argument, or inside the input (an
          // installment's `input.id`, a purchase's `input.chargeId`).
          const input = variables.input as
            | { id?: unknown; chargeId?: unknown }
            | undefined;
          const mine =
            Boolean(rowId) &&
            query.includes('$expectedVersion') &&
            (variables.id === rowId ||
              variables.transferId === rowId ||
              input?.id === rowId ||
              input?.chargeId === rowId);
          if (!mine) {
            if (!rowId || !isMutation(query)) return gql<R>(query, variables);
            // Another change in this action: if it moves the row, that is
            // this action's doing, unless the row had moved already.
            const before = (await read(rowId))?.version ?? null;
            const data = await gql<R>(query, variables);
            if (before !== null && before === version.current)
              adopt(await read(rowId));
            return data;
          }
          versioned = true;
          sent =
            (variables.input as Record<string, unknown> | undefined) ?? null;
          return gql<R>(query, {
            ...variables,
            expectedVersion: version.current,
          }).then(async (data) => {
            // Saved: the next change to this row (in this save or the next) starts from its new version.
            const row = await read(rowId);
            if (row) adopt(row);
            else version.current = null;
            return data;
          });
        };
        try {
          return await action(run);
        } catch (error) {
          if (!versioned || !isConflict(error)) throw error;
          const row = await read(rowId);
          // Only derived fields moved: nobody edited it, save on the new version.
          if (
            row &&
            seen.current &&
            quietRetries < 2 &&
            editedSince(entity, seen.current, row.data).length === 0
          ) {
            quietRetries += 1;
            adopt(row);
            continue;
          }
          const choice = await ask({ mine: sent, current: row?.data ?? null });
          if (choice === 'mine' && row) {
            adopt(row);
            continue;
          }
          router.refresh();
          throw new ConflictReloaded();
        }
      }
    },
    [ask, read, router, entity],
  );

  return React.useMemo(() => Object.assign(guard, { own }), [guard, own]);
}
