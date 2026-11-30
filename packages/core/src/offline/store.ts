import type {
  Conflict,
  Entity,
  OpStatus,
  OutboxOp,
  RowData,
  ServerRow,
  SyncState,
} from './types';

/** How a list is narrowed: equal fields, one range, an order. */
export interface ListQuery {
  where?: Record<string, unknown>;
  range?: { field: string; gte?: string | number; lte?: string | number };
  orderBy?: { field: string; dir: 'asc' | 'desc' }[];
}

/**
 * The device's database, as the offline engine needs it. The app backs it
 * with SQLite (encrypted); tests use `MemoryStore`. Two layers:
 * - base: the rows exactly as the server last sent them;
 * - local: what screens read (base + the pending changes replayed).
 */
export interface LocalStore {
  getBase(entity: Entity, id: string): Promise<ServerRow | null>;
  putBase(rows: ServerRow[]): Promise<void>;
  deleteBase(keys: { entity: Entity; id: string }[]): Promise<void>;
  /** Base rows whose field equals the value (children of a deleted row). */
  baseWhere(entity: Entity, field: string, value: string): Promise<ServerRow[]>;
  /** Every base row's key (a full download removes the ones it didn't bring). */
  baseKeys(): Promise<{ entity: Entity; id: string }[]>;

  get(entity: Entity, id: string): Promise<RowData | null>;
  list(entity: Entity, query?: ListQuery): Promise<RowData[]>;
  putLocal(entity: Entity, id: string, data: RowData, dirty: boolean): Promise<void>;
  removeLocal(entity: Entity, id: string): Promise<void>;

  ops(statuses?: OpStatus[]): Promise<OutboxOp[]>;
  addOp(op: OutboxOp): Promise<void>;
  updateOp(opId: string, patch: Partial<OutboxOp>): Promise<void>;
  removeOp(opId: string): Promise<void>;
  nextSeq(): Promise<number>;

  conflicts(): Promise<Conflict[]>;
  putConflict(conflict: Conflict): Promise<void>;
  removeConflict(opId: string): Promise<void>;

  state(): Promise<SyncState>;
  setState(patch: Partial<SyncState>): Promise<void>;

  /**
   * Everything `work` does through `tx` runs as one unit (one SQLite
   * transaction); other writes wait until it ends, so a unit that fails
   * never takes someone else's write with it.
   */
  transaction<T>(work: (tx: LocalStore) => Promise<T>): Promise<T>;
}

const key = (entity: Entity, id: string) => `${entity}:${id}`;

function matches(row: RowData, query: ListQuery | undefined): boolean {
  if (!query) return true;
  for (const [field, value] of Object.entries(query.where ?? {})) {
    if (Array.isArray(value) ? !value.includes(row[field]) : row[field] !== value) return false;
  }
  if (query.range) {
    const v = row[query.range.field] as string | number | null | undefined;
    if (v === null || v === undefined) return false;
    if (query.range.gte !== undefined && v < query.range.gte) return false;
    if (query.range.lte !== undefined && v > query.range.lte) return false;
  }
  return true;
}

export function sortRows(rows: RowData[], orderBy: ListQuery['orderBy']): RowData[] {
  if (!orderBy?.length) return rows;
  return [...rows].sort((a, b) => {
    for (const { field, dir } of orderBy) {
      const x = a[field] as string | number | null;
      const y = b[field] as string | number | null;
      if (x === y) continue;
      if (x === null || x === undefined) return 1;
      if (y === null || y === undefined) return -1;
      return (x < y ? -1 : 1) * (dir === 'asc' ? 1 : -1);
    }
    return 0;
  });
}

/** The store in memory: tests, and a fallback while SQLite isn't ready. */
export class MemoryStore implements LocalStore {
  private base = new Map<string, ServerRow>();
  private local = new Map<string, { entity: Entity; data: RowData; dirty: boolean }>();
  private outbox = new Map<string, OutboxOp>();
  private conflictRows = new Map<string, Conflict>();
  private seq = 0;
  private syncState: SyncState;

  constructor(deviceId = 'test-device') {
    this.syncState = {
      cursor: null,
      bootstrapped: false,
      lastSyncAt: null,
      lastPullAt: null,
      lastPushAt: null,
      deviceId,
      userId: null,
    };
  }

  async getBase(entity: Entity, id: string) {
    return this.base.get(key(entity, id)) ?? null;
  }
  async putBase(rows: ServerRow[]) {
    for (const row of rows) {
      // Never an older version over a newer one.
      const current = this.base.get(key(row.entity, row.id));
      if (current && current.version > row.version) continue;
      this.base.set(key(row.entity, row.id), structuredClone(row));
    }
  }
  async baseKeys() {
    return [...this.base.values()].map((r) => ({ entity: r.entity, id: r.id }));
  }
  async deleteBase(keys: { entity: Entity; id: string }[]) {
    for (const k of keys) this.base.delete(key(k.entity, k.id));
  }
  async baseWhere(entity: Entity, field: string, value: string) {
    return [...this.base.values()].filter((r) => r.entity === entity && r.data[field] === value);
  }

  async get(entity: Entity, id: string) {
    const row = this.local.get(key(entity, id));
    return row ? structuredClone(row.data) : null;
  }
  async list(entity: Entity, query?: ListQuery) {
    const rows = [...this.local.values()]
      .filter((r) => r.entity === entity && matches(r.data, query))
      .map((r) => structuredClone(r.data));
    return sortRows(rows, query?.orderBy);
  }
  async putLocal(entity: Entity, id: string, data: RowData, dirty: boolean) {
    this.local.set(key(entity, id), { entity, data: structuredClone(data), dirty });
  }
  async removeLocal(entity: Entity, id: string) {
    this.local.delete(key(entity, id));
  }

  async ops(statuses?: OpStatus[]) {
    return [...this.outbox.values()]
      .filter((op) => !statuses || statuses.includes(op.status))
      .sort((a, b) => a.seq - b.seq)
      .map((op) => structuredClone(op));
  }
  async addOp(op: OutboxOp) {
    this.outbox.set(op.opId, structuredClone(op));
  }
  async updateOp(opId: string, patch: Partial<OutboxOp>) {
    const op = this.outbox.get(opId);
    if (op) this.outbox.set(opId, { ...op, ...structuredClone(patch) });
  }
  async removeOp(opId: string) {
    this.outbox.delete(opId);
  }
  async nextSeq() {
    this.seq += 1;
    return this.seq;
  }

  async conflicts() {
    return [...this.conflictRows.values()].map((c) => structuredClone(c));
  }
  async putConflict(conflict: Conflict) {
    this.conflictRows.set(conflict.opId, structuredClone(conflict));
  }
  async removeConflict(opId: string) {
    this.conflictRows.delete(opId);
  }

  async state() {
    return { ...this.syncState };
  }
  async setState(patch: Partial<SyncState>) {
    this.syncState = { ...this.syncState, ...patch };
  }

  private queue: Promise<unknown> = Promise.resolve();
  async transaction<T>(work: (tx: LocalStore) => Promise<T>): Promise<T> {
    // One unit at a time, like SQLite; its writes are undone if it fails.
    const run = async () => {
      const saved = this.snapshot();
      try {
        return await work(this);
      } catch (error) {
        this.restore(saved);
        throw error;
      }
    };
    const next = this.queue.then(run, run);
    this.queue = next.catch(() => undefined);
    return next;
  }
  private snapshot() {
    return structuredClone({
      base: this.base,
      local: this.local,
      outbox: this.outbox,
      conflictRows: this.conflictRows,
      seq: this.seq,
      syncState: this.syncState,
    });
  }
  private restore(saved: ReturnType<MemoryStore['snapshot']>) {
    Object.assign(this, saved);
  }
}
