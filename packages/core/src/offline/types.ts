import type { StoredLabel } from './labels';

/**
 * The device's offline copy. A row is a server row as `syncChanges` sends it
 * (Prisma column names, dates as ISO strings, decimals as numbers or
 * strings), plus what the device changed on top. Local state is always
 * "the server's rows + the pending changes replayed", so a pull never
 * loses an offline change and a change never hides a server update.
 */

/** A synced table ("Transaction", "Account"…), as the API names it. */
export type Entity = string;

export type RowData = Record<string, unknown> & { id?: string };

export interface ServerRow {
  entity: Entity;
  id: string;
  version: number;
  data: RowData;
}

/** What a local change does to the rows, replayable on any newer server base. */
export type Effect =
  | { kind: 'put'; entity: Entity; id: string; data: RowData }
  | {
      kind: 'patch';
      entity: Entity;
      id: string;
      set?: RowData;
      /** Numbers moved by a delta (a balance), so they add up on a newer base. */
      inc?: Record<string, number>;
    }
  | { kind: 'delete'; entity: Entity; id: string };

/**
 * pending → inflight → applied (the server took it; it keeps showing until
 * the next complete pull brings the server's rows), or conflict (the user
 * decides), rejected (the server refused it: edit or discard), blocked (it
 * needs a change that was rejected).
 */
export type OpStatus = 'pending' | 'inflight' | 'applied' | 'conflict' | 'rejected' | 'blocked';

/** One change made on the device, waiting to reach the server (syncPush). */
export interface OutboxOp {
  opId: string;
  /** Order of the changes on this device. */
  seq: number;
  entity: Entity;
  /** create | update | delete | a command. */
  kind: string;
  entityId: string | null;
  args: Record<string, unknown> | null;
  /** The server version the change was made on (updates, deletes). */
  baseVersion: number | null;
  /** The server row it was made on: only real edits by someone else conflict. */
  baseValues: RowData | null;
  /** When it was made on the device (ISO). */
  clientWrittenAt: string;
  /** What it does locally, replayed over every new server base. */
  effects: Effect[];
  /** A short description for the pending list ("Nuevo gasto · Starbucks"). */
  label: StoredLabel;
  status: OpStatus;
  attempts: number;
  /** Not before this time (ISO): backoff after a failed push. */
  nextAttemptAt: string | null;
  /** When the server took it (ISO). */
  appliedAt: string | null;
  /** The row's version once the server applied it: it stops replaying when the copy has it. */
  appliedVersion?: number | null;
  /** The server's id of the row it made, when not `entityId` (an existing contact, a restored row). */
  appliedRowId?: string | null;
  /** Times the server answered RETRY (after 8 it is shown as refused). */
  retries?: number;
  errorCode: string | null;
  error: string | null;
  /** Rows this change needs that another pending change creates. */
  dependsOn: string[];
}

/** A change the server didn't take because the row moved there: the user decides. */
export interface Conflict {
  opId: string;
  entity: Entity;
  entityId: string;
  /** The row as the device had it when the change was made. */
  base: RowData | null;
  /** The device's version (base + the change). */
  mine: RowData | null;
  /** The server's version now; null when deleted there. */
  server: RowData | null;
  serverVersion: number | null;
  /** When each side was written (ISO, both on the server's clock). */
  mineWrittenAt: string;
  serverWrittenAt: string | null;
  createdAt: string;
  /** Rows a restore needs besides this one (a transfer's sides, a budget's caps, a loan's charges). */
  related?: Record<string, RowData | RowData[]>;
}

export interface SyncState {
  cursor: string | null;
  /** The first download (everything) finished: local reads are complete. */
  bootstrapped: boolean;
  lastSyncAt: string | null;
  lastPullAt: string | null;
  lastPushAt: string | null;
  deviceId: string;
  /** The user the copy belongs to. */
  userId: string | null;
  /** Inside the first download: where it got to (it goes on from there next time). */
  pullCursor?: string | null;
  /** How the copy's rows are written; an older one is downloaded again (see DATA_FORMAT). */
  dataFormat?: number;
  /** The server's clock minus the device's (ms): write times are compared on the server's clock. */
  clockSkewMs?: number;
}
