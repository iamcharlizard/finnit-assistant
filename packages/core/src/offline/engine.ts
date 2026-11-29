import { finishPull, mergePullPage, rebuild, touchedKeys } from './rebase';
import type { LocalStore } from './store';
import type { Conflict, Effect, Entity, OutboxOp, RowData, ServerRow } from './types';

/** What the API answers to one pushed change (syncPush). */
export interface PushResult {
  opId: string;
  status: 'APPLIED' | 'CONFLICT' | 'REJECTED' | 'RETRY';
  code?: string | null;
  message?: string | null;
  serverRow?: { entity: Entity; id: string; version: number; data: RowData } | null;
  deleted?: boolean | null;
}

/** A page of syncChanges. */
export interface PullPage {
  rows: ServerRow[];
  tombstones: { entity: Entity; id: string; version: number }[];
  cursor: string;
  hasMore: boolean;
  entity?: string | null;
  entityIndex: number;
  entityCount: number;
}

/** How the engine talks to the API (the app's GraphQL client; tests fake it). */
export interface SyncTransport {
  pull(cursor: string | null, limit: number): Promise<PullPage>;
  push(
    deviceId: string,
    ops: {
      opId: string;
      entity: string;
      kind: string;
      entityId: string | null;
      args: Record<string, unknown> | null;
      baseVersion: number | null;
      baseValues: RowData | null;
      clientWrittenAt: string;
    }[],
  ): Promise<PushResult[]>;
}

export interface EngineClock {
  now(): Date;
  uuid(): string;
}

/** A change a screen made, before it gets its order and id. */
export interface LocalChange {
  entity: Entity;
  kind: string;
  entityId: string | null;
  args: Record<string, unknown> | null;
  /** The server row the change was made on (updates, deletes). */
  base?: ServerRow | null;
  effects: Effect[];
  label: string;
  dependsOn?: string[];
}

const PUSH_BATCH = 50;
const PULL_LIMIT = 500;
/** Backoff after a failed push: 2 s doubling up to 5 min. */
export function backoffMs(attempts: number): number {
  return Math.min(2000 * 2 ** Math.max(0, attempts - 1), 5 * 60_000);
}

/**
 * Records a change made on the device: it shows right away (local rows)
 * and waits in the outbox until a push takes it to the server.
 */
export async function recordChange(store: LocalStore, clock: EngineClock, change: LocalChange): Promise<OutboxOp> {
  return store.transaction(async () => {
    const op: OutboxOp = {
      opId: clock.uuid(),
      seq: await store.nextSeq(),
      entity: change.entity,
      kind: change.kind,
      entityId: change.entityId,
      args: change.args,
      baseVersion: change.base?.version ?? null,
      baseValues: change.base?.data ?? null,
      clientWrittenAt: clock.now().toISOString(),
      effects: change.effects,
      label: change.label,
      status: 'pending',
      attempts: 0,
      nextAttemptAt: null,
      appliedAt: null,
      errorCode: null,
      error: null,
      dependsOn: change.dependsOn ?? [],
    };
    await store.addOp(op);
    await rebuild(store, touchedKeys([op]));
    return op;
  });
}

/** Rows a change needs that an earlier pending change creates. */
function createdBy(ops: OutboxOp[]): Map<string, OutboxOp> {
  const map = new Map<string, OutboxOp>();
  for (const op of ops) {
    for (const effect of op.effects) if (effect.kind === 'put') map.set(effect.id, op);
  }
  return map;
}

/**
 * Sends the pending changes in order, in batches. A change waits behind an
 * open conflict on the same row, and is blocked when a change it needs was
 * refused.
 */
export async function pushPending(
  store: LocalStore,
  transport: SyncTransport,
  clock: EngineClock,
): Promise<{ sent: number; stoppedByNetwork: boolean }> {
  const state = await store.state();
  let sent = 0;
  for (;;) {
    const all = await store.ops();
    const now = clock.now().toISOString();
    const stuck = new Set(
      all.filter((op) => op.status === 'conflict' || op.status === 'rejected' || op.status === 'blocked').map((op) => op.entityId),
    );
    const refused = new Set(all.filter((op) => op.status === 'rejected' || op.status === 'blocked').map((op) => op.opId));
    const creators = createdBy(all);
    const ready: OutboxOp[] = [];
    for (const op of all) {
      if (op.status !== 'pending') continue;
      if (op.nextAttemptAt && op.nextAttemptAt > now) break; // keep the order
      if (op.entityId && stuck.has(op.entityId)) break;
      const needs = op.dependsOn.map((id) => creators.get(id)).filter((dep): dep is OutboxOp => Boolean(dep));
      if (needs.some((dep) => refused.has(dep.opId))) {
        await store.updateOp(op.opId, { status: 'blocked', errorCode: 'DEPENDENCY_FAILED' });
        continue;
      }
      // It waits for the answer on what it needs (sent first, in this batch
      // or an earlier one): if that's refused, this one is blocked, not sent.
      if (needs.some((dep) => dep.status !== 'applied')) break;
      ready.push(op);
      if (ready.length >= PUSH_BATCH) break;
    }
    if (ready.length === 0) return { sent, stoppedByNetwork: false };

    for (const op of ready) await store.updateOp(op.opId, { status: 'inflight' });
    let results: PushResult[];
    try {
      results = await transport.push(
        state.deviceId,
        ready.map((op) => ({
          opId: op.opId,
          entity: op.entity,
          kind: op.kind,
          entityId: op.entityId,
          args: op.args,
          baseVersion: op.baseVersion,
          baseValues: op.baseValues,
          clientWrittenAt: op.clientWrittenAt,
        })),
      );
    } catch {
      // No connection (or the server failed): try them again later.
      for (const op of ready) {
        await store.updateOp(op.opId, {
          status: 'pending',
          attempts: op.attempts + 1,
          nextAttemptAt: new Date(clock.now().getTime() + backoffMs(op.attempts + 1)).toISOString(),
        });
      }
      return { sent, stoppedByNetwork: true };
    }

    await store.transaction(async () => {
      const touched: { entity: Entity; id: string }[] = [];
      for (const op of ready) {
        const result = results.find((r) => r.opId === op.opId);
        if (!result || result.status === 'RETRY') {
          await store.updateOp(op.opId, {
            status: 'pending',
            attempts: op.attempts + 1,
            nextAttemptAt: new Date(clock.now().getTime() + backoffMs(op.attempts + 1)).toISOString(),
            error: result?.message ?? null,
          });
          continue;
        }
        if (result.status === 'APPLIED') {
          await store.updateOp(op.opId, { status: 'applied', appliedAt: clock.now().toISOString(), error: null });
          sent += 1;
          continue;
        }
        if (result.status === 'REJECTED') {
          await store.updateOp(op.opId, {
            status: 'rejected',
            errorCode: result.code ?? null,
            error: result.message ?? null,
          });
          continue;
        }
        // CONFLICT: the server's row becomes the base; the device keeps
        // showing its version until the user chooses.
        const server = result.serverRow ?? null;
        if (server) {
          await store.putBase([{ entity: server.entity, id: server.id, version: server.version, data: server.data }]);
        } else if (op.entityId) {
          await store.deleteBase([{ entity: op.entity, id: op.entityId }]);
        }
        const mine = op.entityId ? await store.get(op.entity, op.entityId) : null;
        const conflict: Conflict = {
          opId: op.opId,
          entity: op.entity,
          entityId: op.entityId ?? '',
          base: op.baseValues,
          mine,
          server: server?.data ?? null,
          serverVersion: server?.version ?? null,
          mineWrittenAt: op.clientWrittenAt,
          serverWrittenAt:
            (server?.data.clientUpdatedAt as string | null | undefined) ??
            (server?.data.updatedAt as string | null | undefined) ??
            null,
          createdAt: clock.now().toISOString(),
        };
        await store.putConflict(conflict);
        await store.updateOp(op.opId, { status: 'conflict' });
        if (op.entityId) touched.push({ entity: op.entity, id: op.entityId });
      }
      await rebuild(store, touched);
    });
    await store.setState({ lastPushAt: clock.now().toISOString() });
  }
}

/**
 * Brings what changed on the server (everything the first time), page by
 * page, then rebuilds what screens read. `onProgress` reports the first
 * download's progress.
 */
export async function pullChanges(
  store: LocalStore,
  transport: SyncTransport,
  clock: EngineClock,
  onProgress?: (progress: { entity: string | null; index: number; count: number }) => void,
): Promise<void> {
  const startedAt = clock.now().toISOString();
  let cursor = (await store.state()).cursor;
  const touched: { entity: Entity; id: string }[] = [];
  for (;;) {
    const page = await transport.pull(cursor, PULL_LIMIT);
    await store.transaction(async () => {
      touched.push(...(await mergePullPage(store, page)));
      // The cursor moves only once the window is complete: a pull cut
      // short starts its window again (rows apply idempotently).
      if (!page.hasMore) await store.setState({ cursor: page.cursor });
    });
    onProgress?.({ entity: page.entity ?? null, index: page.entityIndex, count: page.entityCount });
    cursor = page.cursor;
    if (!page.hasMore) break;
  }
  await store.transaction(async () => {
    await finishPull(store, touched, startedAt);
    const now = clock.now().toISOString();
    await store.setState({ bootstrapped: true, lastPullAt: now, lastSyncAt: now });
  });
}

/** A push, then a pull: one full sync. */
export async function syncOnce(
  store: LocalStore,
  transport: SyncTransport,
  clock: EngineClock,
  onProgress?: (progress: { entity: string | null; index: number; count: number }) => void,
): Promise<{ offline: boolean }> {
  const pushed = await pushPending(store, transport, clock);
  if (pushed.stoppedByNetwork) return { offline: true };
  try {
    await pullChanges(store, transport, clock, onProgress);
  } catch {
    return { offline: true };
  }
  return { offline: false };
}

/** What the user chose for a conflict. */
export type ConflictChoice = 'mine' | 'server';

/**
 * Settles a conflict:
 * - 'server': the device's change is dropped (the server's row shows);
 * - 'mine': it is sent again on top of the server's version — for an edit
 *   of something deleted on the server, as a restore with the device's row.
 */
export async function resolveConflict(
  store: LocalStore,
  clock: EngineClock,
  opId: string,
  choice: ConflictChoice,
): Promise<void> {
  await store.transaction(async () => {
    const op = (await store.ops()).find((o) => o.opId === opId);
    const conflict = (await store.conflicts()).find((c) => c.opId === opId);
    if (!op || !conflict) return;
    await store.removeConflict(opId);
    if (choice === 'server') {
      await store.removeOp(opId);
    } else {
      // Sent again under a new id (the server keeps the first answer per id).
      const deletedThere = conflict.server === null && op.kind !== 'delete' && conflict.mine;
      await store.removeOp(opId);
      await store.addOp({
        ...op,
        opId: clock.uuid(),
        status: 'pending',
        attempts: 0,
        nextAttemptAt: null,
        errorCode: null,
        error: null,
        ...(deletedThere
          ? // Deleted there, edited here: bring it back as it is here.
            { kind: 'restore', args: { row: conflict.mine }, baseVersion: null, baseValues: null }
          : { baseVersion: conflict.serverVersion, baseValues: conflict.server }),
      });
    }
    await rebuild(store, touchedKeys([op]));
  });
}

/** Drops a change the server refused (or one blocked behind it). */
export async function discardChange(store: LocalStore, opId: string): Promise<void> {
  await store.transaction(async () => {
    const op = (await store.ops()).find((o) => o.opId === opId);
    if (!op) return;
    await store.removeOp(opId);
    await store.removeConflict(opId);
    await rebuild(store, touchedKeys([op]));
  });
}
