import * as SQLite from 'expo-sqlite';

import type { ListQuery, LocalStore } from '@finnit/core/offline/store';
import { sortRows } from '@finnit/core/offline/store';
import type { Conflict, OpStatus, OutboxOp, RowData, ServerRow, SyncState } from '@finnit/core/offline/types';

const SCHEMA_VERSION = 2;

const MIGRATIONS = [
  `CREATE TABLE IF NOT EXISTS base_rows (entity TEXT NOT NULL, id TEXT NOT NULL, version INTEGER NOT NULL, data TEXT NOT NULL, PRIMARY KEY (entity, id));
   CREATE TABLE IF NOT EXISTS rows (entity TEXT NOT NULL, id TEXT NOT NULL, data TEXT NOT NULL, dirty INTEGER NOT NULL DEFAULT 0, PRIMARY KEY (entity, id));
   CREATE INDEX IF NOT EXISTS rows_entity ON rows (entity);
   CREATE TABLE IF NOT EXISTS outbox (op_id TEXT PRIMARY KEY, seq INTEGER NOT NULL, status TEXT NOT NULL, data TEXT NOT NULL);
   CREATE INDEX IF NOT EXISTS outbox_seq ON outbox (seq);
   CREATE TABLE IF NOT EXISTS conflicts (op_id TEXT PRIMARY KEY, data TEXT NOT NULL);
   CREATE TABLE IF NOT EXISTS meta (key TEXT PRIMARY KEY, value TEXT NOT NULL);
   CREATE TABLE IF NOT EXISTS query_cache (op_key TEXT PRIMARY KEY, data TEXT NOT NULL, fetched_at TEXT NOT NULL);`,
  // Files waiting to upload (receipts, screenshots, statements, attachments).
  `CREATE TABLE IF NOT EXISTS file_jobs (id TEXT PRIMARY KEY, created_at TEXT NOT NULL, data TEXT NOT NULL);`,
];

/** Server answers kept for offline screens; the oldest go first. */
const QUERY_CACHE_MAX = 300;

const parse = <T,>(text: string): T => JSON.parse(text) as T;

/** A JSON field of a row in SQL (field names come from code, never from users). */
const field = (name: string) => {
  if (!/^\w+$/.test(name)) throw new Error(`Bad field ${name}`);
  return `json_extract(data, '$.${name}')`;
};

/** The database file of an offline copy (`copyId`: the user and the API, see `copyIdOf`). */
export const databaseName = (copyId: string) => `finnit-${copyId}.db`;

/**
 * The offline copy in SQLite, encrypted with SQLCipher: one file per user
 * and API (`finnit-<userId>@<api host>.db`), so two people on one phone, or
 * one person's production and testing data, never mix.
 *
 * Writes go one unit at a time: a `transaction` holds the database until
 * it ends, and a write from elsewhere (a screen's change while a pull is
 * saving a page) waits for it instead of slipping into it, so a unit that
 * rolls back never takes someone else's write with it. Inside a unit, its
 * `tx` writes directly.
 */
export class SqliteStore implements LocalStore {
  private lock: Promise<unknown> = Promise.resolve();
  /** True on the view a transaction hands its work (it already holds the lock). */
  private inTx = false;
  /**
   * What screens read, parsed once per change: lists are kept by entity
   * and query until a write touches that entity (the history reads every
   * movement on each render).
   */
  private readonly lists = new Map<string, Map<string, RowData[]>>();

  private constructor(private readonly db: SQLite.SQLiteDatabase) {}

  static async open(copyId: string, key: string, deviceId: string, userId = copyId): Promise<SqliteStore> {
    const db = await SQLite.openDatabaseAsync(databaseName(copyId));
    // SQLCipher: the key goes first, before any other statement.
    await db.execAsync(`PRAGMA key = '${key.replace(/'/g, "''")}';`);
    // Without SQLCipher in the build, PRAGMA key does nothing and the copy
    // would be written in the clear: refuse to keep it then.
    const cipher = await db.getFirstAsync<{ cipher_version?: string }>('PRAGMA cipher_version').catch(() => null);
    if (!cipher?.cipher_version) {
      await db.closeAsync().catch(() => undefined);
      throw new Error('OFFLINE_NOT_ENCRYPTED');
    }
    await db.execAsync('PRAGMA journal_mode = WAL;');
    const version = (await db.getFirstAsync<{ user_version: number }>('PRAGMA user_version'))?.user_version ?? 0;
    for (let v = version; v < SCHEMA_VERSION; v++) await db.execAsync(MIGRATIONS[v]!);
    if (version < SCHEMA_VERSION) await db.execAsync(`PRAGMA user_version = ${SCHEMA_VERSION}`);
    const store = new SqliteStore(db);
    if (!(await db.getFirstAsync("SELECT 1 FROM meta WHERE key = 'state'"))) {
      await store.setState({
        cursor: null,
        bootstrapped: false,
        lastSyncAt: null,
        lastPullAt: null,
        lastPushAt: null,
        deviceId,
        userId,
      });
    }
    return store;
  }

  /** Whether a user has changes or files on this phone the server doesn't have yet. */
  async hasPending(): Promise<boolean> {
    const ops = await this.db.getFirstAsync<{ n: number }>("SELECT COUNT(*) AS n FROM outbox WHERE status <> 'applied'");
    const files = await this.db.getFirstAsync<{ n: number }>('SELECT COUNT(*) AS n FROM file_jobs');
    return (ops?.n ?? 0) + (files?.n ?? 0) > 0;
  }

  /** Runs a write now inside a unit, or after the unit that holds the database. */
  private write<T>(work: () => Promise<T>): Promise<T> {
    if (this.inTx) return work();
    const next = this.lock.then(work, work);
    this.lock = next.catch(() => undefined);
    return next;
  }

  private forget(entity: string) {
    this.lists.delete(entity);
  }

  /** Files waiting to upload, oldest first. */
  async fileJobs<T>(): Promise<T[]> {
    const rows = await this.db.getAllAsync<{ data: string }>('SELECT data FROM file_jobs ORDER BY created_at');
    return rows.map((r) => parse<T>(r.data));
  }

  async putFileJob(job: { id: string; createdAt: string }): Promise<void> {
    await this.write(() =>
      this.db.runAsync('INSERT OR REPLACE INTO file_jobs (id, created_at, data) VALUES (?, ?, ?)', [job.id, job.createdAt, JSON.stringify(job)]),
    );
  }

  async removeFileJob(id: string): Promise<void> {
    await this.write(() => this.db.runAsync('DELETE FROM file_jobs WHERE id = ?', [id]));
  }

  /** Deletes an offline copy (closed first). */
  static async delete(copyId: string): Promise<void> {
    await SQLite.deleteDatabaseAsync(databaseName(copyId)).catch(() => undefined);
  }

  async close(): Promise<void> {
    await this.lock.catch(() => undefined);
    await this.db.closeAsync();
  }

  async getBase(entity: string, id: string) {
    const row = await this.db.getFirstAsync<{ version: number; data: string }>(
      'SELECT version, data FROM base_rows WHERE entity = ? AND id = ?',
      [entity, id],
    );
    return row ? { entity, id, version: row.version, data: parse<RowData>(row.data) } : null;
  }

  async putBase(rows: ServerRow[]) {
    await this.write(async () => {
      for (const row of rows) {
        // Never an older version over a newer one.
        await this.db.runAsync(
          `INSERT INTO base_rows (entity, id, version, data) VALUES (?, ?, ?, ?)
           ON CONFLICT (entity, id) DO UPDATE SET version = excluded.version, data = excluded.data
           WHERE excluded.version >= base_rows.version`,
          [row.entity, row.id, row.version, JSON.stringify(row.data)],
        );
      }
    });
  }

  async deleteBase(keys: { entity: string; id: string }[]) {
    await this.write(async () => {
      for (const k of keys) await this.db.runAsync('DELETE FROM base_rows WHERE entity = ? AND id = ?', [k.entity, k.id]);
    });
  }

  async baseWhere(entity: string, name: string, value: string) {
    const rows = await this.db.getAllAsync<{ id: string; version: number; data: string }>(
      `SELECT id, version, data FROM base_rows WHERE entity = ? AND ${field(name)} = ?`,
      [entity, value],
    );
    return rows.map((r) => ({ entity, id: r.id, version: r.version, data: parse<RowData>(r.data) }));
  }

  async baseKeys() {
    return this.db.getAllAsync<{ entity: string; id: string }>('SELECT entity, id FROM base_rows');
  }

  async get(entity: string, id: string) {
    const row = await this.db.getFirstAsync<{ data: string }>('SELECT data FROM rows WHERE entity = ? AND id = ?', [entity, id]);
    return row ? parse<RowData>(row.data) : null;
  }

  async list(entity: string, query?: ListQuery) {
    const key = JSON.stringify(query ?? null);
    const kept = this.lists.get(entity)?.get(key);
    // Copies: callers may change what they get.
    if (kept) return kept.map((row) => ({ ...row }));
    const where = ['entity = ?'];
    const params: (string | number | null)[] = [entity];
    for (const [name, value] of Object.entries(query?.where ?? {})) {
      if (Array.isArray(value)) {
        where.push(`${field(name)} IN (${value.map(() => '?').join(', ') || 'NULL'})`);
        params.push(...(value as (string | number)[]));
      } else if (value === null) {
        where.push(`${field(name)} IS NULL`);
      } else {
        where.push(`${field(name)} = ?`);
        params.push(typeof value === 'boolean' ? Number(value) : (value as string | number));
      }
    }
    if (query?.range) {
      if (query.range.gte !== undefined) {
        where.push(`${field(query.range.field)} >= ?`);
        params.push(query.range.gte);
      }
      if (query.range.lte !== undefined) {
        where.push(`${field(query.range.field)} <= ?`);
        params.push(query.range.lte);
      }
    }
    const rows = await this.db.getAllAsync<{ data: string }>(`SELECT data FROM rows WHERE ${where.join(' AND ')}`, params);
    const parsed = sortRows(
      rows.map((r) => parse<RowData>(r.data)),
      query?.orderBy,
    );
    // Kept only outside a unit (inside one, it may still roll back).
    if (!this.inTx) {
      const byQuery = this.lists.get(entity) ?? new Map<string, RowData[]>();
      byQuery.set(key, parsed);
      this.lists.set(entity, byQuery);
    }
    return parsed.map((row) => ({ ...row }));
  }

  async putLocal(entity: string, id: string, data: RowData, dirty: boolean) {
    await this.write(async () => {
      this.forget(entity);
      await this.db.runAsync('INSERT OR REPLACE INTO rows (entity, id, data, dirty) VALUES (?, ?, ?, ?)', [
        entity,
        id,
        JSON.stringify(data),
        dirty ? 1 : 0,
      ]);
    });
  }

  async removeLocal(entity: string, id: string) {
    await this.write(async () => {
      this.forget(entity);
      await this.db.runAsync('DELETE FROM rows WHERE entity = ? AND id = ?', [entity, id]);
    });
  }

  async ops(statuses?: OpStatus[]) {
    const rows = statuses
      ? await this.db.getAllAsync<{ data: string }>(
          `SELECT data FROM outbox WHERE status IN (${statuses.map(() => '?').join(', ')}) ORDER BY seq`,
          statuses,
        )
      : await this.db.getAllAsync<{ data: string }>('SELECT data FROM outbox ORDER BY seq');
    return rows.map((r) => parse<OutboxOp>(r.data));
  }

  async addOp(op: OutboxOp) {
    await this.write(() =>
      this.db.runAsync('INSERT OR REPLACE INTO outbox (op_id, seq, status, data) VALUES (?, ?, ?, ?)', [
        op.opId,
        op.seq,
        op.status,
        JSON.stringify(op),
      ]),
    );
  }

  async updateOp(opId: string, patch: Partial<OutboxOp>) {
    await this.write(async () => {
      const row = await this.db.getFirstAsync<{ data: string }>('SELECT data FROM outbox WHERE op_id = ?', [opId]);
      if (!row) return;
      const next = { ...parse<OutboxOp>(row.data), ...patch };
      await this.db.runAsync('UPDATE outbox SET status = ?, data = ? WHERE op_id = ?', [next.status, JSON.stringify(next), opId]);
    });
  }

  async removeOp(opId: string) {
    await this.write(() => this.db.runAsync('DELETE FROM outbox WHERE op_id = ?', [opId]));
  }

  async nextSeq() {
    return this.write(async () => {
      const row = await this.db.getFirstAsync<{ seq: number | null }>('SELECT MAX(seq) AS seq FROM outbox');
      const last = Number((await this.meta('seq')) ?? 0);
      const next = Math.max(last, row?.seq ?? 0) + 1;
      await this.setMeta('seq', String(next));
      return next;
    });
  }

  async conflicts() {
    const rows = await this.db.getAllAsync<{ data: string }>('SELECT data FROM conflicts');
    return rows.map((r) => parse<Conflict>(r.data));
  }

  async putConflict(conflict: Conflict) {
    await this.write(() =>
      this.db.runAsync('INSERT OR REPLACE INTO conflicts (op_id, data) VALUES (?, ?)', [conflict.opId, JSON.stringify(conflict)]),
    );
  }

  async removeConflict(opId: string) {
    await this.write(() => this.db.runAsync('DELETE FROM conflicts WHERE op_id = ?', [opId]));
  }

  async state() {
    return parse<SyncState>((await this.meta('state')) ?? '{}');
  }

  async setState(patch: Partial<SyncState>) {
    await this.write(async () => {
      const current = (await this.meta('state')) ? await this.state() : ({} as SyncState);
      await this.setMeta('state', JSON.stringify({ ...current, ...patch }));
    });
  }

  async transaction<T>(work: (tx: LocalStore) => Promise<T>): Promise<T> {
    if (this.inTx) return work(this);
    return this.write(async () => {
      const view = Object.create(this) as SqliteStore;
      view.inTx = true;
      let result!: T;
      try {
        await this.db.withTransactionAsync(async () => {
          result = await work(view);
        });
      } catch (error) {
        // What it read while it ran may have been rolled back.
        this.lists.clear();
        throw error;
      }
      return result;
    });
  }

  /** The last server answer to an operation (offline screens show it). */
  async cachedQuery(opKey: string): Promise<{ data: Record<string, unknown>; fetchedAt: string } | null> {
    const row = await this.db.getFirstAsync<{ data: string; fetched_at: string }>(
      'SELECT data, fetched_at FROM query_cache WHERE op_key = ?',
      [opKey],
    );
    return row ? { data: parse(row.data), fetchedAt: row.fetched_at } : null;
  }

  async cacheQuery(opKey: string, data: unknown, fetchedAt: string): Promise<void> {
    await this.write(async () => {
      await this.db.runAsync('INSERT OR REPLACE INTO query_cache (op_key, data, fetched_at) VALUES (?, ?, ?)', [
        opKey,
        JSON.stringify(data),
        fetchedAt,
      ]);
      await this.db.runAsync(
        'DELETE FROM query_cache WHERE op_key NOT IN (SELECT op_key FROM query_cache ORDER BY fetched_at DESC LIMIT ?)',
        [QUERY_CACHE_MAX],
      );
    });
  }

  /** Forgets every kept server answer (they may hold text the copy must not keep). */
  async clearQueryCache(): Promise<void> {
    await this.write(() => this.db.runAsync('DELETE FROM query_cache'));
  }

  private async meta(key: string): Promise<string | null> {
    return (await this.db.getFirstAsync<{ value: string }>('SELECT value FROM meta WHERE key = ?', [key]))?.value ?? null;
  }

  private async setMeta(key: string, value: string): Promise<void> {
    await this.db.runAsync('INSERT OR REPLACE INTO meta (key, value) VALUES (?, ?)', [key, value]);
  }
}
