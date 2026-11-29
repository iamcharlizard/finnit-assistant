'use client';

import * as React from 'react';
import { useRouter } from 'next/navigation';

import type { GqlRunner } from '@finnit/core/graphql/request';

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

/**
 * Keeps an edit from overwriting what another device saved meanwhile:
 * the row's version is read when the dialog opens, and the save sends it
 * (`expectedVersion`) on the mutation of that row. When it changed, the
 * user sees their values against the current ones and keeps theirs (saved
 * again on the new version) or the current ones (`ConflictReloaded` is
 * thrown and the page reloads).
 *
 * `entity` is the API's table name ("RecurringExpense", "Goal"…).
 */
export function useConflictGuard(
  entity: string,
  id: string | null | undefined,
) {
  const ask = useConflictAsk();
  const router = useRouter();
  const version = React.useRef<number | null>(null);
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
    version.current = null;
    void read(id).then((row) => {
      if (!cancelled) version.current = row?.version ?? null;
    });
    return () => {
      cancelled = true;
    };
  }, [read, id]);

  return React.useCallback(
    async <T>(action: (run: GqlRunner) => Promise<T>): Promise<T> => {
      const rowId = current.current;
      for (;;) {
        let sent: Record<string, unknown> | null = null;
        let versioned = false;
        const run: GqlRunner = <R>(
          query: string,
          variables: Record<string, unknown> = {},
        ) => {
          const mine =
            Boolean(rowId) &&
            query.includes('$expectedVersion') &&
            (variables.id === rowId || variables.transferId === rowId);
          if (!mine) return gql<R>(query, variables);
          versioned = true;
          sent =
            (variables.input as Record<string, unknown> | undefined) ?? null;
          return gql<R>(query, {
            ...variables,
            expectedVersion: version.current,
          }).then(async (data) => {
            // Saved: the next change to this row (in this save or the next) starts from its new version.
            version.current = (await read(rowId))?.version ?? null;
            return data;
          });
        };
        try {
          return await action(run);
        } catch (error) {
          if (!versioned || !isConflict(error)) throw error;
          const row = await read(rowId);
          const choice = await ask({ mine: sent, current: row?.data ?? null });
          if (choice === 'mine' && row) {
            version.current = row.version;
            continue;
          }
          router.refresh();
          throw new ConflictReloaded();
        }
      }
    },
    [ask, read, router],
  );
}
