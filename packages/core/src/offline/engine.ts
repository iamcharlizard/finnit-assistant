import type { OpLabel } from './labels';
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
  /** APPLIED: the server's id of the row when it isn't the device's. */
  realId?: string | null;
  /** APPLIED: the row's version after the change. */
  version?: number | null;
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
  /** The server's clock when it answered (ISO). */
  serverTime?: string | null;
  /** The cursor is older than what the server keeps: download everything again. */
  reset?: boolean | null;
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
  label: OpLabel;
  dependsOn?: string[];
}

/**
 * How the copy's rows are written. 2: dates as ISO instants in UTC (the
 * API's syncChanges since the review fixes). A copy written in an older
 * format is downloaded again once (its pending changes stay).
 */
export const DATA_FORMAT = 2;

/** After this many RETRY answers a change is shown as refused (the user edits or discards it). */
export const MAX_RETRIES = 8;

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
  return store.transaction(async (tx) => {
    const op: OutboxOp = {
      opId: clock.uuid(),
      seq: await tx.nextSeq(),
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
    await tx.addOp(op);
    await rebuild(tx, touchedKeys([op]));
    return op;
  });
}

/** Ids of the rows a change creates. */
const createdIds = (op: OutboxOp) => op.effects.filter((e) => e.kind === 'put').map((e) => e.id);

/** Rows a change needs that an earlier pending change creates. */
function createdBy(ops: OutboxOp[]): Map<string, OutboxOp> {
  const map = new Map<string, OutboxOp>();
  for (const op of ops) for (const id of createdIds(op)) map.set(id, op);
  return map;
}

/** The changes ready to send now, in order; the rest wait for what holds their row. */
async function readyBatch(store: LocalStore, now: string): Promise<OutboxOp[]> {
  const all = await store.ops();
  const creators = createdBy(all);
  // Rows held back: an open conflict on them, or an earlier change of
  // theirs still waiting. Later changes of those rows keep their order;
  // changes of other rows go on.
  const held = new Set<string>();
  for (const op of all) {
    // A conflict holds its row; so does a change still on its way up.
    if (op.status === 'conflict' || op.status === 'inflight') {
      if (op.entityId) held.add(op.entityId);
      for (const id of createdIds(op)) held.add(id);
    }
  }
  const refused = new Set(all.filter((op) => op.status === 'rejected' || op.status === 'blocked').map((op) => op.opId));
  const ready: OutboxOp[] = [];
  for (const op of all) {
    if (op.status !== 'pending') continue;
    const ids = [op.entityId, ...createdIds(op)].filter((id): id is string => Boolean(id));
    const hold = () => {
      for (const id of ids) held.add(id);
    };
    const needs = op.dependsOn.map((id) => creators.get(id)).filter((dep): dep is OutboxOp => Boolean(dep) && dep!.opId !== op.opId);
    if (needs.some((dep) => refused.has(dep.opId))) {
      await store.updateOp(op.opId, { status: 'blocked', errorCode: 'DEPENDENCY_FAILED' });
      refused.add(op.opId);
      hold();
      continue;
    }
    if (ids.some((id) => held.has(id)) || op.dependsOn.some((id) => held.has(id))) {
      hold();
      continue;
    }
    if (op.nextAttemptAt && op.nextAttemptAt > now) {
      hold();
      continue;
    }
    // It waits for the answer on what it needs (sent first, in this batch
    // or an earlier one): if that's refused, this one is blocked, not sent.
    if (needs.some((dep) => dep.status !== 'applied' && !ready.includes(dep))) {
      hold();
      continue;
    }
    if (needs.some((dep) => ready.includes(dep))) {
      // Its creator goes in this batch: it goes in the next one.
      hold();
      continue;
    }
    ready.push(op);
    if (ready.length >= PUSH_BATCH) break;
  }
  return ready;
}

/** Rows a restore needs besides the restored one, read while the device still has them. */
async function relatedRows(store: LocalStore, entity: Entity, mine: RowData | null): Promise<Conflict['related']> {
  if (!mine) return undefined;
  if (entity === 'Transfer') {
    const from = await store.get('Transaction', String(mine.fromTxnId));
    const to = await store.get('Transaction', String(mine.toTxnId));
    return { ...(from && { from }), ...(to && { to }) };
  }
  if (entity === 'Budget') return { caps: await store.list('BUDGET_CATEGORY', { where: { budgetId: mine.id } }) };
  if (entity === 'Debt') return { charges: await store.list('DebtCharge', { where: { debtId: mine.id } }) };
  // A purchase's installments: the ones the user changed come back as they were.
  if (entity === 'DebtCharge') return { installments: await store.list('DebtChargeInstallment', { where: { chargeId: mine.id } }) };
  return undefined;
}

/**
 * Changes left "on their way up" by a push that never answered (the app
 * was closed or the system stopped the background task mid-push): they go
 * back to pending and are sent again (the server answers a resend with the
 * first answer). Only one push runs at a time on a device, so any change
 * still marked inflight when a push starts was cut short.
 */
export async function recoverInterrupted(store: LocalStore): Promise<number> {
  return store.transaction(async (tx) => {
    const cut = await tx.ops(['inflight']);
    for (const op of cut) await tx.updateOp(op.opId, { status: 'pending', nextAttemptAt: null });
    return cut.length;
  });
}

/**
 * Sends the pending changes in order, in batches. A change waits behind an
 * open conflict on its row (and so do the changes that need it); changes
 * of other rows go on. One that needs a refused change is blocked.
 */
export async function pushPending(
  store: LocalStore,
  transport: SyncTransport,
  clock: EngineClock,
): Promise<{ sent: number; stoppedByNetwork: boolean }> {
  const state = await store.state();
  const skew = state.clockSkewMs ?? 0;
  await recoverInterrupted(store);
  let sent = 0;
  for (;;) {
    const ready = await store.transaction((tx) => readyBatch(tx, clock.now().toISOString()));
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

    await store.transaction(async (tx) => {
      const touched: { entity: Entity; id: string }[] = [];
      for (const op of ready) {
        const result = results.find((r) => r.opId === op.opId);
        if (!result || result.status === 'RETRY') {
          const retries = (op.retries ?? 0) + 1;
          await tx.updateOp(
            op.opId,
            retries >= MAX_RETRIES
              ? { status: 'rejected', retries, errorCode: 'RETRY_LIMIT', error: result?.message ?? null }
              : {
                  status: 'pending',
                  retries,
                  attempts: op.attempts + 1,
                  nextAttemptAt: new Date(clock.now().getTime() + backoffMs(op.attempts + 1)).toISOString(),
                  error: result?.message ?? null,
                },
          );
          continue;
        }
        if (result.status === 'APPLIED') {
          await tx.updateOp(op.opId, {
            status: 'applied',
            appliedAt: clock.now().toISOString(),
            appliedVersion: result.version ?? null,
            appliedRowId: result.realId ?? null,
            error: null,
          });
          sent += 1;
          continue;
        }
        if (result.status === 'REJECTED') {
          await tx.updateOp(op.opId, {
            status: 'rejected',
            errorCode: result.code ?? null,
            error: result.message ?? null,
          });
          continue;
        }
        // CONFLICT: the server's row becomes the base; the device keeps
        // showing its version until the user chooses.
        const server = result.serverRow ?? null;
        const mine = op.entityId ? await tx.get(op.entity, op.entityId) : null;
        if (server) {
          await tx.putBase([{ entity: server.entity, id: server.id, version: server.version, data: server.data }]);
        } else if (op.entityId) {
          await tx.deleteBase([{ entity: op.entity, id: op.entityId }]);
          // Deleted there: the device's version keeps showing (a patch on
          // nothing would hide it) until the user decides.
          if (mine) {
            await tx.updateOp(op.opId, {
              effects: [
                { kind: 'put', entity: op.entity, id: op.entityId, data: mine },
                ...op.effects.filter((e) => !(e.entity === op.entity && e.id === op.entityId)),
              ],
            });
          }
        }
        const conflict: Conflict = {
          opId: op.opId,
          entity: op.entity,
          entityId: op.entityId ?? '',
          base: op.baseValues,
          mine,
          server: server?.data ?? null,
          serverVersion: server?.version ?? null,
          // On the server's clock, like the other side's time.
          mineWrittenAt: new Date(new Date(op.clientWrittenAt).getTime() + skew).toISOString(),
          serverWrittenAt:
            (server?.data.clientUpdatedAt as string | null | undefined) ??
            (server?.data.updatedAt as string | null | undefined) ??
            null,
          createdAt: clock.now().toISOString(),
          related: server ? undefined : await relatedRows(tx, op.entity, mine),
        };
        await tx.putConflict(conflict);
        await tx.updateOp(op.opId, { status: 'conflict' });
        if (op.entityId) touched.push({ entity: op.entity, id: op.entityId });
      }
      await rebuild(tx, touched);
    });
    await store.setState({ lastPushAt: clock.now().toISOString() });
  }
}

/**
 * Brings what changed on the server (everything the first time), page by
 * page, then rebuilds what screens read. `onProgress` reports the first
 * download's progress.
 *
 * A full download (the first one, a copy in an older format, or the
 * server asking for it after cleaning up old deletions) replaces the copy:
 * rows it didn't bring are gone from the server. The first download goes
 * on where it got to when it was cut short.
 */
export async function pullChanges(
  store: LocalStore,
  transport: SyncTransport,
  clock: EngineClock,
  onProgress?: (progress: { entity: string | null; index: number; count: number }) => void,
): Promise<{ changed: boolean }> {
  const startedAt = clock.now().toISOString();
  let state = await store.state();
  if ((state.dataFormat ?? 1) < DATA_FORMAT && state.cursor !== null) {
    await store.setState({ cursor: null, pullCursor: null });
    state = await store.state();
  }
  let full = state.cursor === null;
  // Only a first download goes on from a cut: a full one that replaces a
  // copy starts over (it needs every row it brings to know what's gone).
  let resuming = full && !state.bootstrapped && Boolean(state.pullCursor);
  let cursor = resuming ? (state.pullCursor ?? null) : state.cursor;
  const touched: { entity: Entity; id: string }[] = [];
  const gone: { entity: Entity; id: string }[] = [];
  const seen = new Set<string>();
  for (;;) {
    const page = await transport.pull(cursor, PULL_LIMIT);
    if (page.reset) {
      // The server cleaned up deletions older than this copy: start over.
      // A first download cut short starts over too (its rows may come from
      // a database restored over since): what this one doesn't bring goes.
      await store.setState({ cursor: null, pullCursor: null });
      cursor = null;
      full = true;
      resuming = false;
      seen.clear();
      continue;
    }
    await store.transaction(async (tx) => {
      const merged = await mergePullPage(tx, page);
      touched.push(...merged.touched);
      gone.push(...merged.gone);
      for (const row of page.rows) seen.add(`${row.entity}:${row.id}`);
      // The cursor moves only once the window is complete: a pull cut
      // short starts its window again (rows apply idempotently).
      if (!page.hasMore) await tx.setState({ cursor: page.cursor, pullCursor: null });
      else if (full && !state.bootstrapped) await tx.setState({ pullCursor: page.cursor });
      if (page.serverTime) {
        await tx.setState({ clockSkewMs: new Date(page.serverTime).getTime() - clock.now().getTime() });
      }
    });
    onProgress?.({ entity: page.entity ?? null, index: page.entityIndex, count: page.entityCount });
    cursor = page.cursor;
    if (!page.hasMore) break;
  }
  await store.transaction(async (tx) => {
    let extra: { entity: Entity; id: string }[] = [];
    if (full) {
      const all = await tx.baseKeys();
      if (!resuming) {
        // What a full download didn't bring is no longer on the server.
        const stale = all.filter((k) => !seen.has(`${k.entity}:${k.id}`));
        await tx.deleteBase(stale);
        gone.push(...stale);
      }
      // Every screen row comes from the new copy (and the pending changes).
      extra = [...all, ...touchedKeys(await tx.ops())];
    }
    await finishPull(tx, touched, gone, startedAt, extra);
    const now = clock.now().toISOString();
    await tx.setState({ bootstrapped: true, lastPullAt: now, lastSyncAt: now, dataFormat: DATA_FORMAT });
  });
  // Nothing came in or went away: screens have nothing new to show.
  return { changed: full || touched.length > 0 || gone.length > 0 };
}

/**
 * A push, then a pull: one full sync. `changed`: something was sent or
 * came in (screens reload only then).
 */
export async function syncOnce(
  store: LocalStore,
  transport: SyncTransport,
  clock: EngineClock,
  onProgress?: (progress: { entity: string | null; index: number; count: number }) => void,
): Promise<{ offline: boolean; changed: boolean }> {
  const pushed = await pushPending(store, transport, clock);
  if (pushed.stoppedByNetwork) return { offline: true, changed: pushed.sent > 0 };
  try {
    const pulled = await pullChanges(store, transport, clock, onProgress);
    return { offline: false, changed: pushed.sent > 0 || pulled.changed };
  } catch {
    return { offline: true, changed: pushed.sent > 0 };
  }
}

/** What the user chose for a conflict. */
export type ConflictChoice = 'mine' | 'server';

/** Entities the API can bring back after another device deleted them. */
export const RESTORABLE = new Set([
  'Transaction',
  'Transfer',
  'Account',
  'Category',
  'RecurringExpense',
  'Debt',
  'DebtCharge',
  'DebtPayment',
  'Budget',
  'Goal',
  'GoalContribution',
  'Contact',
  'MerchantAlias',
]);

/** Whether "Restaurar" can be offered for this conflict (see `restoreLimit` for the reason when not). */
export function canRestore(conflict: Pick<Conflict, 'entity' | 'mine' | 'server'>): boolean {
  return conflict.server === null && conflict.mine !== null && restoreLimit(conflict) === null;
}

/** Why a deleted row can't come back from this device, or null when it can. */
export function restoreLimit(conflict: Pick<Conflict, 'entity' | 'mine'>): 'unsupported' | 'transferSide' | 'loanSchedule' | 'withMovement' | 'privateRule' | null {
  const mine = conflict.mine;
  if (!RESTORABLE.has(conflict.entity) || !mine) return 'unsupported';
  if (conflict.entity === 'Transaction' && mine.type !== 'expense' && mine.type !== 'income') return 'transferSide';
  if (conflict.entity === 'RecurringExpense' && mine.debtId) return 'loanSchedule';
  if (conflict.entity === 'DebtPayment' && !mine.isHistorical) return 'withMovement';
  if (conflict.entity === 'MerchantAlias' && !mine.pattern) return 'privateRule';
  return null;
}

/**
 * Settles a conflict:
 * - 'server': the device's change is dropped (the server's row shows);
 * - 'mine': it is sent again on top of the server's version — for an edit
 *   of something deleted on the server, as a restore with the device's row.
 * Later pending changes of the same row now build on the server's version.
 */
export async function resolveConflict(
  store: LocalStore,
  clock: EngineClock,
  opId: string,
  choice: ConflictChoice,
): Promise<void> {
  await store.transaction(async (tx) => {
    const op = (await tx.ops()).find((o) => o.opId === opId);
    const conflict = (await tx.conflicts()).find((c) => c.opId === opId);
    if (!op || !conflict) return;
    await tx.removeConflict(opId);
    await tx.removeOp(opId);
    if (choice === 'mine') {
      // Deleted there, edited here: bring it back as it is here.
      const deletedThere = conflict.server === null && op.kind !== 'delete';
      if (!deletedThere || canRestore(conflict)) {
        await tx.addOp({
          ...op,
          // Sent again under a new id (the server keeps the first answer per id).
          opId: clock.uuid(),
          status: 'pending',
          attempts: 0,
          retries: 0,
          nextAttemptAt: null,
          errorCode: null,
          error: null,
          ...(deletedThere
            ? {
                kind: 'restore',
                args: { row: conflict.mine, newId: clock.uuid(), related: conflict.related ?? {} },
                baseVersion: null,
                baseValues: null,
              }
            : { baseVersion: conflict.serverVersion, baseValues: conflict.server }),
        });
      }
    }
    // What the user did next to this row builds on the server's version now.
    if (op.entityId) {
      for (const later of await tx.ops(['pending', 'rejected'])) {
        if (later.entityId === op.entityId && later.seq > op.seq && later.baseVersion !== null) {
          await tx.updateOp(later.opId, { baseVersion: conflict.serverVersion, baseValues: conflict.server });
        }
      }
    }
    await rebuild(tx, touchedKeys([op]));
  });
}

/** Drops a change the server refused (or one blocked behind it). */
export async function discardChange(store: LocalStore, opId: string): Promise<void> {
  await store.transaction(async (tx) => {
    const op = (await tx.ops()).find((o) => o.opId === opId);
    if (!op) return;
    await tx.removeOp(opId);
    await tx.removeConflict(opId);
    await rebuild(tx, touchedKeys([op]));
  });
}
