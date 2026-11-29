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

const parse = <T,>(text: string): T => JSON.parse(text) as T;

/** A JSON field of a row in SQL (field names come from code, never from users). */
const field = (name: string) => {
  if (!/^\w+$/.test(name)) throw new Error(`Bad field ${name}`);
  return `json_extract(data, '$.${name}')`;
};

/**
 * The offline copy in SQLite, encrypted with SQLCipher: one file per user
 * (`finnit-<userId>.db`), so two people on one phone never mix data.
 */
export class SqliteStore implements LocalStore {
  private queue: Promise<unknown> = Promise.resolve();
  private depth = 0;

  private constructor(private readonly db: SQLite.SQLiteDatabase) {}

  static async open(userId: string, key: string, deviceId: string): Promise<SqliteStore> {
    const db = await SQLite.openDatabaseAsync(`finnit-${userId}.db`);
    // SQLCipher: the key goes first, before any other statement.
    await db.execAsync(`PRAGMA key = '${key.replace(/'/g, "''")}'; PRAGMA journal_mode = WAL;`);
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

  /** Files waiting to upload, oldest first. */
  async fileJobs<T>(): Promise<T[]> {
    const rows = await this.db.getAllAsync<{ data: string }>('SELECT data FROM file_jobs ORDER BY created_at');
    return rows.map((r) => parse<T>(r.data));
  }

  async putFileJob(job: { id: string; createdAt: string }): Promise<void> {
    await this.db.runAsync('INSERT OR REPLACE INTO file_jobs (id, created_at, data) VALUES (?, ?, ?)', [job.id, job.createdAt, JSON.stringify(job)]);
  }

  async removeFileJob(id: string): Promise<void> {
    await this.db.runAsync('DELETE FROM file_jobs WHERE id = ?', [id]);
  }

  /** Deletes a user's offline copy (closed first). */
  static async delete(userId: string): Promise<void> {
    await SQLite.deleteDatabaseAsync(`finnit-${userId}.db`).catch(() => undefined);
  }

  async close(): Promise<void> {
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
    for (const row of rows) {
      await this.db.runAsync('INSERT OR REPLACE INTO base_rows (entity, id, version, data) VALUES (?, ?, ?, ?)', [
        row.entity,
        row.id,
        row.version,
        JSON.stringify(row.data),
      ]);
    }
  }

  async deleteBase(keys: { entity: string; id: string }[]) {
    for (const k of keys) await this.db.runAsync('DELETE FROM base_rows WHERE entity = ? AND id = ?', [k.entity, k.id]);
  }

  async baseWhere(entity: string, name: string, value: string) {
    const rows = await this.db.getAllAsync<{ id: string; version: number; data: string }>(
      `SELECT id, version, data FROM base_rows WHERE entity = ? AND ${field(name)} = ?`,
      [entity, value],
    );
    return rows.map((r) => ({ entity, id: r.id, version: r.version, data: parse<RowData>(r.data) }));
  }

  async get(entity: string, id: string) {
    const row = await this.db.getFirstAsync<{ data: string }>('SELECT data FROM rows WHERE entity = ? AND id = ?', [entity, id]);
    return row ? parse<RowData>(row.data) : null;
  }

  async list(entity: string, query?: ListQuery) {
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
    return sortRows(rows.map((r) => parse<RowData>(r.data)), query?.orderBy);
  }

  async putLocal(entity: string, id: string, data: RowData, dirty: boolean) {
    await this.db.runAsync('INSERT OR REPLACE INTO rows (entity, id, data, dirty) VALUES (?, ?, ?, ?)', [
      entity,
      id,
      JSON.stringify(data),
      dirty ? 1 : 0,
    ]);
  }

  async removeLocal(entity: string, id: string) {
    await this.db.runAsync('DELETE FROM rows WHERE entity = ? AND id = ?', [entity, id]);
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
    await this.db.runAsync('INSERT OR REPLACE INTO outbox (op_id, seq, status, data) VALUES (?, ?, ?, ?)', [
      op.opId,
      op.seq,
      op.status,
      JSON.stringify(op),
    ]);
  }

  async updateOp(opId: string, patch: Partial<OutboxOp>) {
    const row = await this.db.getFirstAsync<{ data: string }>('SELECT data FROM outbox WHERE op_id = ?', [opId]);
    if (!row) return;
    const next = { ...parse<OutboxOp>(row.data), ...patch };
    await this.db.runAsync('UPDATE outbox SET status = ?, data = ? WHERE op_id = ?', [next.status, JSON.stringify(next), opId]);
  }

  async removeOp(opId: string) {
    await this.db.runAsync('DELETE FROM outbox WHERE op_id = ?', [opId]);
  }

  async nextSeq() {
    const row = await this.db.getFirstAsync<{ seq: number | null }>('SELECT MAX(seq) AS seq FROM outbox');
    const last = Number((await this.meta('seq')) ?? 0);
    const next = Math.max(last, row?.seq ?? 0) + 1;
    await this.setMeta('seq', String(next));
    return next;
  }

  async conflicts() {
    const rows = await this.db.getAllAsync<{ data: string }>('SELECT data FROM conflicts');
    return rows.map((r) => parse<Conflict>(r.data));
  }

  async putConflict(conflict: Conflict) {
    await this.db.runAsync('INSERT OR REPLACE INTO conflicts (op_id, data) VALUES (?, ?)', [conflict.opId, JSON.stringify(conflict)]);
  }

  async removeConflict(opId: string) {
    await this.db.runAsync('DELETE FROM conflicts WHERE op_id = ?', [opId]);
  }

  async state() {
    return parse<SyncState>((await this.meta('state')) ?? '{}');
  }

  async setState(patch: Partial<SyncState>) {
    const current = (await this.meta('state')) ? await this.state() : ({} as SyncState);
    await this.setMeta('state', JSON.stringify({ ...current, ...patch }));
  }

  async transaction<T>(work: () => Promise<T>): Promise<T> {
    // Nested units join the outer one; separate ones wait their turn.
    if (this.depth > 0) return work();
    const run = async () => {
      let result!: T;
      this.depth += 1;
      try {
        await this.db.withTransactionAsync(async () => {
          result = await work();
        });
      } finally {
        this.depth -= 1;
      }
      return result;
    };
    const next = this.queue.then(run, run);
    this.queue = next.catch(() => undefined);
    return next;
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
    await this.db.runAsync('INSERT OR REPLACE INTO query_cache (op_key, data, fetched_at) VALUES (?, ?, ?)', [
      opKey,
      JSON.stringify(data),
      fetchedAt,
    ]);
  }

  private async meta(key: string): Promise<string | null> {
    return (await this.db.getFirstAsync<{ value: string }>('SELECT value FROM meta WHERE key = ?', [key]))?.value ?? null;
  }

  private async setMeta(key: string, value: string): Promise<void> {
    await this.db.runAsync('INSERT OR REPLACE INTO meta (key, value) VALUES (?, ?)', [key, value]);
  }
}
