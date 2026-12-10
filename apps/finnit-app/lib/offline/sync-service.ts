import { AppState } from 'react-native';
import NetInfo, { type NetInfoState } from '@react-native-community/netinfo';
import * as Crypto from 'expo-crypto';

import {
  DATA_FORMAT,
  discardChange,
  resolveConflict,
  syncOnce,
  type ConflictChoice,
  type EngineClock,
  type PullPage,
  type PushResult,
  type SyncTransport,
} from '@finnit/core/offline/engine';
import type { Conflict, OutboxOp } from '@finnit/core/offline/types';

import { Directory } from 'expo-file-system';
import { defaultDatabaseDirectory } from 'expo-sqlite';

import { API_ORIGIN } from '@/lib/api/config';
import { readItem, readItemOrThrow, writeItem, writeItemOrThrow } from '@/lib/session/storage';
import { emitTransactionsChanged } from '@/lib/transactions/events';
import { deleteQueuedFiles, fileQueue } from './file-queue';
import { SqliteStore } from './sqlite-store';

const SYNC_CHANGES = `query SyncChanges($cursor: String, $limit: Int) {
  syncChanges(cursor: $cursor, limit: $limit) {
    rows { entity id version data }
    tombstones { entity id version }
    cursor hasMore entity entityIndex entityCount serverTime reset
  }
}`;

const SYNC_PUSH = `mutation SyncPush($input: SyncPushInput!) {
  syncPush(input: $input) {
    opId status code message deleted realId version
    serverRow { entity id version data }
  }
}`;

/** The two sync operations bypass the device's own answers (they ARE the sync). */
export const SYNC_OPERATIONS = new Set(['SyncChanges', 'SyncPush']);

/** Runs a raw GraphQL request through the app's client (token, refresh). */
export type GraphqlRunner = <T>(query: string, variables: Record<string, unknown>) => Promise<T>;

/** How a sync went: `offline` without a connection, `skipped` with no offline copy yet. */
export type SyncOutcome = 'ok' | 'offline' | 'error' | 'skipped';

export interface SyncStatus {
  /** The phone has a connection (NetInfo). */
  online: boolean;
  syncing: boolean;
  /** The first download finished: screens read the device's copy. */
  bootstrapped: boolean;
  /** First download progress (0–1), null when not downloading. */
  progress: number | null;
  pending: OutboxOp[];
  rejected: OutboxOp[];
  conflicts: Conflict[];
  /** The changes waiting for the user's decision (one per conflict). */
  held: OutboxOp[];
  lastSyncAt: string | null;
  /** The session ended: changes wait until the user signs in again. */
  signedOut: boolean;
}

const INITIAL: SyncStatus = {
  online: true,
  syncing: false,
  bootstrapped: false,
  progress: null,
  pending: [],
  rejected: [],
  conflicts: [],
  held: [],
  lastSyncAt: null,
  signedOut: false,
};

const WRITE_DEBOUNCE_MS = 1500;
const RETRY_TICK_MS = 15000;

function hexKey(bytes: Uint8Array): string {
  return [...bytes].map((b) => b.toString(16).padStart(2, '0')).join('');
}

/**
 * The id of a user's copy for the API this build talks to (`<userId>@<host>`):
 * the same person has the same id in production and testing (testing is a
 * copy), so a copy per user alone would mix both. Copies written before this
 * have only the user id; they belong to no API and go when idle.
 */
export function copyIdOf(userId: string): string {
  let host = API_ORIGIN;
  try {
    host = new URL(API_ORIGIN).host;
  } catch {
    // Not a URL: its characters below.
  }
  return `${userId}@${host.toLowerCase().replace(/[^a-z0-9.-]/g, '_')}`;
}

/** The offline copies on this phone (their database files): users per API. */
function copiesOnDevice(): string[] {
  try {
    const dir = new Directory(String(defaultDatabaseDirectory));
    if (!dir.exists) return [];
    return dir
      .list()
      .map((entry) => /^finnit-(.+)\.db$/.exec(entry.name)?.[1])
      .filter((id): id is string => Boolean(id));
  } catch {
    return [];
  }
}

/** Deletes every offline copy on the phone and its queued files (a local-data reset). */
export async function deleteAllCopies(): Promise<void> {
  for (const copy of copiesOnDevice()) {
    await SqliteStore.delete(copy);
    deleteQueuedFiles(copy);
  }
}

/**
 * The database key, made once per device and kept in the Keychain. A key
 * that can't be read right now (the Keychain failed, the phone is locked)
 * is never replaced: that would make every copy unreadable. A new key is
 * made only when there is none and no copy that needed one; copies left
 * without their key (a restored backup) can't be opened and go away.
 */
async function databaseKey(): Promise<string> {
  const key = readItemOrThrow('offlineDbKey');
  if (key) return key;
  for (const copy of copiesOnDevice()) {
    await SqliteStore.delete(copy);
    deleteQueuedFiles(copy);
  }
  const fresh = hexKey(await Crypto.getRandomBytesAsync(32));
  await writeItemOrThrow('offlineDbKey', fresh);
  return fresh;
}

/**
 * The other copies on this phone (other people's, or this person's for
 * another API) with nothing waiting to upload: kept until another copy
 * opens here, then deleted (they come back with their next sign-in).
 * Copies with pending changes stay for when their owner and API return.
 */
async function dropIdleCopies(current: string, key: string): Promise<void> {
  for (const copy of copiesOnDevice()) {
    if (copy === current) continue;
    try {
      const other = await SqliteStore.open(copy, key, 'cleanup');
      const pending = await other.hasPending();
      await other.close();
      if (!pending) {
        await SqliteStore.delete(copy);
        deleteQueuedFiles(copy);
      }
    } catch {
      // Unreadable: leave it.
    }
  }
}

function deviceId(): string {
  let id = readItem('deviceId');
  if (!id) {
    id = Crypto.randomUUID();
    void writeItem('deviceId', id);
  }
  return id;
}

const isOnline = (state: NetInfoState) => Boolean(state.isConnected) && state.isInternetReachable !== false;

/**
 * The device's offline copy for the signed-in user: opens it, keeps it in
 * sync (when the connection comes back, when the app returns, shortly
 * after each change, on demand) and tells screens how it's going.
 */
class OfflineSync {
  store: SqliteStore | null = null;
  userId: string | null = null;
  private run: GraphqlRunner | null = null;
  private status: SyncStatus = INITIAL;
  private listeners = new Set<(status: SyncStatus) => void>();
  private stopWatching: (() => void)[] = [];
  private running: Promise<SyncOutcome> | null = null;
  private again = false;
  private writeTimer: ReturnType<typeof setTimeout> | null = null;

  readonly clock: EngineClock = { now: () => new Date(), uuid: () => Crypto.randomUUID() };

  private transport: SyncTransport = {
    pull: async (cursor, limit) =>
      (await this.run!<{ syncChanges: PullPage }>(SYNC_CHANGES, { cursor, limit })).syncChanges,
    push: async (device, ops) =>
      (await this.run!<{ syncPush: PushResult[] }>(SYNC_PUSH, { input: { deviceId: device, ops } })).syncPush,
  };

  /** Opens the user's copy and starts syncing (on sign-in, or at launch). */
  async start(userId: string, run: GraphqlRunner): Promise<void> {
    if (this.userId === userId && this.store) {
      this.run = run;
      fileQueue.setRunner(run);
      this.setStatus({ signedOut: false });
      void this.sync();
      return;
    }
    await this.stop();
    this.userId = userId;
    this.run = run;
    const key = await databaseKey();
    const copy = copyIdOf(userId);
    this.store = await SqliteStore.open(copy, key, deviceId(), userId);
    // A copy written before the review fixes: what it kept from the server
    // (answers that may hold private text) goes; its rows come again.
    if (((await this.store.state()).dataFormat ?? 1) < DATA_FORMAT) await this.store.clearQueryCache();
    await writeItem('lastUser', userId);
    void dropIdleCopies(copy, key);
    await fileQueue.attach(
      this.store,
      run,
      (transactionId) => this.transactionState(transactionId),
      () => this.status.online,
      { copyId: copy, keyHex: key },
    );
    await this.refreshStatus({ signedOut: false });

    const net = NetInfo.addEventListener((state) => {
      const online = isOnline(state);
      const cameBack = online && !this.status.online;
      this.setStatus({ online });
      if (cameBack) void this.sync();
    });
    const app = AppState.addEventListener('change', (state) => {
      if (state === 'active') void this.sync();
    });
    const tick = setInterval(() => {
      if (this.status.online && this.status.pending.length > 0) void this.sync();
    }, RETRY_TICK_MS);
    this.stopWatching = [net, () => app.remove(), () => clearInterval(tick)];
    this.setStatus({ online: isOnline(await NetInfo.fetch()) });
    void this.sync();
  }

  /** The session ended: the copy and its pending changes stay for the next sign-in. */
  pause(): void {
    this.run = null;
    fileQueue.setRunner(null);
    this.setStatus({ signedOut: true });
  }

  /** Closes the copy (another user signs in, or the user signed out and discarded it). */
  async stop(): Promise<void> {
    for (const stop of this.stopWatching) stop();
    this.stopWatching = [];
    if (this.writeTimer) clearTimeout(this.writeTimer);
    await this.running?.catch(() => undefined);
    fileQueue.detach();
    await this.store?.close().catch(() => undefined);
    this.store = null;
    this.userId = null;
    this.status = INITIAL;
    this.emit();
  }

  /** A change was made on the device: sync a moment later (several changes go together). */
  afterLocalWrite(): void {
    void this.refreshStatus();
    if (this.writeTimer) clearTimeout(this.writeTimer);
    this.writeTimer = setTimeout(() => void this.sync(), WRITE_DEBOUNCE_MS);
  }

  /**
   * Push, then pull. Calls while one runs make it run once more after.
   * Says how it went (a pull to refresh tells the user): `skipped` when
   * there is no offline copy yet (screens ask the API themselves).
   */
  sync(): Promise<SyncOutcome> {
    if (!this.status.online) return Promise.resolve('offline');
    if (!this.store || !this.run) return Promise.resolve('skipped');
    if (this.running) {
      this.again = true;
      return this.running;
    }
    this.running = (async () => {
      this.setStatus({ syncing: true });
      let outcome: SyncOutcome = 'ok';
      try {
        do {
          this.again = false;
          const result = await syncOnce(this.store!, this.transport, this.clock, (p) => {
            if (!this.status.bootstrapped) this.setStatus({ progress: p.count ? p.index / p.count : null });
          });
          await this.refreshStatus({ progress: null });
          if (result.offline) {
            outcome = 'offline';
            break;
          }
          // Screens reload with what came in (not after a sync that changed
          // nothing, e.g. coming back to the app: lists kept their place).
          if (result.changed) emitTransactionsChanged(null);
        } while (this.again);
        // Files go after the changes: an attachment's movement is on the server by now.
        await fileQueue.process();
      } catch (error) {
        if (__DEV__) console.warn('[offline] sync failed', error);
        outcome = 'error';
      } finally {
        this.running = null;
        this.setStatus({ syncing: false });
      }
      return outcome;
    })();
    return this.running;
  }

  /** Changes and files not on the server yet (the sign-out warning). */
  pendingCount(): number {
    const s = this.status;
    // Files already uploaded (being read, waiting for review) are on the server.
    return s.pending.length + s.rejected.length + s.conflicts.length + fileQueue.list().filter((job) => !job.resultId).length;
  }

  /**
   * Signing out and dropping what this user has on the phone: the pending
   * changes, the queued files and the offline copy itself.
   */
  async forget(): Promise<void> {
    const userId = this.userId;
    for (const job of fileQueue.list()) await fileQueue.discard(job.id);
    await this.stop();
    if (userId) {
      await SqliteStore.delete(copyIdOf(userId));
      deleteQueuedFiles(copyIdOf(userId));
    }
  }

  async resolve(opId: string, choice: ConflictChoice): Promise<void> {
    if (!this.store) return;
    await resolveConflict(this.store, this.clock, opId, choice);
    emitTransactionsChanged(null);
    this.afterLocalWrite();
  }

  async discard(opId: string): Promise<void> {
    if (!this.store) return;
    await discardChange(this.store, opId);
    emitTransactionsChanged(null);
    await this.refreshStatus();
  }

  /** Whether a movement made on the device has reached the server. */
  private async transactionState(transactionId: string): Promise<'pending' | 'refused' | 'ready'> {
    if (!this.store) return 'pending';
    const op = (await this.store.ops()).find((o) =>
      o.effects.some((e) => e.kind === 'put' && e.entity === 'Transaction' && e.id === transactionId),
    );
    if (!op || op.status === 'applied') return 'ready';
    return op.status === 'rejected' || op.status === 'blocked' ? 'refused' : 'pending';
  }

  getStatus(): SyncStatus {
    return this.status;
  }

  subscribe(listener: (status: SyncStatus) => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  private async refreshStatus(extra: Partial<SyncStatus> = {}): Promise<void> {
    if (!this.store) return;
    const [ops, conflicts, state] = await Promise.all([this.store.ops(), this.store.conflicts(), this.store.state()]);
    this.setStatus({
      ...extra,
      pending: ops.filter((op) => op.status === 'pending' || op.status === 'inflight'),
      rejected: ops.filter((op) => op.status === 'rejected' || op.status === 'blocked'),
      held: ops.filter((op) => op.status === 'conflict'),
      conflicts,
      bootstrapped: state.bootstrapped,
      lastSyncAt: state.lastSyncAt,
    });
  }

  private setStatus(patch: Partial<SyncStatus>): void {
    this.status = { ...this.status, ...patch };
    this.emit();
  }

  private emit(): void {
    for (const listener of this.listeners) listener(this.status);
  }
}

export const offlineSync = new OfflineSync();
