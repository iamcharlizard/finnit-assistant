import { Injectable } from '@nestjs/common';

import { ValidationError } from '../../common/exceptions/graphql-error.exception';
import { PrismaService } from '../../services/prisma.service';
import {
  SYNC_TABLES,
  SYNC_TABLE_BY_NAME,
  type SyncTableConfig,
} from './sync-tables';

/**
 * Where a device is in the pull. A window is every change committed by
 * transactions with lo <= id < hi; hi is the oldest transaction still
 * running when the window opened, so nothing below it can still appear and
 * no change is ever skipped (timestamps can't promise that). The first pull
 * starts at lo = 0: every row, since existing rows have id 0 or more.
 */
interface Cursor {
  lo: string;
  hi?: string;
  /** Inside the window: the table index, then the last (txid, id) sent. */
  e?: number;
  t?: string;
  i?: string;
}

export interface SyncRowOut {
  entity: string;
  id: string;
  version: number;
  data: Record<string, unknown>;
}

export interface SyncTombstoneOut {
  entity: string;
  id: string;
  version: number;
}

export interface SyncChangesPage {
  rows: SyncRowOut[];
  tombstones: SyncTombstoneOut[];
  cursor: string;
  hasMore: boolean;
  /** The table being sent (first download progress). */
  entity: string | null;
  entityIndex: number;
  entityCount: number;
  /** The server's clock (devices compare it with theirs). */
  serverTime: Date;
  /** The cursor is older than the deletions the server keeps: download everything again. */
  reset: boolean;
}

const MAX_LIMIT = 1000;
/** Tombstones come after every table of the window. */
const TOMBSTONES = SYNC_TABLES.length;

const encode = (cursor: Cursor) =>
  Buffer.from(JSON.stringify(cursor)).toString('base64url');

function decode(value: string | null | undefined): Cursor {
  if (!value) return { lo: '0' };
  try {
    const cursor = JSON.parse(
      Buffer.from(value, 'base64url').toString(),
    ) as Cursor;
    if (!/^\d+$/.test(cursor.lo) || (cursor.hi && !/^\d+$/.test(cursor.hi)))
      throw new Error();
    const e = cursor.e;
    if (e !== undefined && (!Number.isInteger(e) || e < 0 || e > TOMBSTONES))
      throw new Error();
    if (
      (cursor.t !== undefined && typeof cursor.t !== 'string') ||
      (cursor.i !== undefined && typeof cursor.i !== 'string')
    )
      throw new Error();
    return cursor;
  } catch {
    throw new ValidationError('Invalid sync cursor');
  }
}

@Injectable()
export class SyncChangesService {
  constructor(private readonly prisma: PrismaService) {}

  async changes(
    userId: string,
    cursorText: string | null,
    limitArg?: number,
  ): Promise<SyncChangesPage> {
    const limit = Math.min(Math.max(limitArg ?? 500, 1), MAX_LIMIT);
    const cursor = decode(cursorText);
    // Deletions older than the cursor were cleaned up: what the device has
    // may hide rows deleted since, so it starts over.
    if (
      cursor.lo !== '0' &&
      BigInt(cursor.lo) <= (await this.tombstoneFloor())
    ) {
      return {
        rows: [],
        tombstones: [],
        cursor: '',
        hasMore: false,
        entity: null,
        entityIndex: 0,
        entityCount: TOMBSTONES + 1,
        serverTime: new Date(),
        reset: true,
      };
    }
    const dates = await this.dateColumns();
    if (!cursor.hi) {
      const [{ hi }] = await this.prisma.$queryRawUnsafe<{ hi: string }[]>(
        `SELECT pg_snapshot_xmin(pg_current_snapshot())::text AS hi`,
      );
      cursor.hi = hi;
      cursor.e = 0;
      delete cursor.t;
      delete cursor.i;
    }

    const rows: SyncRowOut[] = [];
    const tombstones: SyncTombstoneOut[] = [];
    let e = cursor.e ?? 0;
    let afterTxid = cursor.t ?? null;
    let afterId = cursor.i ?? null;

    while (e <= TOMBSTONES && rows.length + tombstones.length < limit) {
      const room = limit - rows.length - tombstones.length;
      const page =
        e < TOMBSTONES
          ? await this.tablePage(
              SYNC_TABLES[e],
              userId,
              cursor,
              afterTxid,
              afterId,
              room,
            )
          : await this.tombstonePage(userId, cursor, afterTxid, afterId, room);
      if (e < TOMBSTONES) {
        for (const r of page)
          rows.push({
            entity: SYNC_TABLES[e].table,
            id: r.id,
            version: r.version,
            data: isoDates(r.data ?? {}, dates.get(SYNC_TABLES[e].table)),
          });
      } else {
        for (const r of page)
          tombstones.push({ entity: r.entity!, id: r.id, version: r.version });
      }
      if (page.length === room) {
        const last = page[page.length - 1];
        afterTxid = last.txid;
        afterId = last.id;
        break;
      }
      e += 1;
      afterTxid = null;
      afterId = null;
    }

    const windowDone = e > TOMBSTONES;
    const next: Cursor = windowDone
      ? { lo: cursor.hi }
      : {
          lo: cursor.lo,
          hi: cursor.hi,
          e,
          ...(afterTxid !== null && { t: afterTxid, i: afterId! }),
        };
    return {
      rows,
      tombstones,
      cursor: encode(next),
      hasMore: !windowDone,
      entity: windowDone ? null : (SYNC_TABLES[e]?.table ?? 'SyncTombstone'),
      entityIndex: Math.min(e, TOMBSTONES),
      entityCount: TOMBSTONES + 1,
      serverTime: new Date(),
      reset: false,
    };
  }

  /** One row as the devices get it (a conflict's server side), or null when it's gone. */
  async row(
    userId: string,
    entity: string,
    id: string,
  ): Promise<SyncRowOut | null> {
    const config = SYNC_TABLE_BY_NAME.get(entity as never);
    if (!config) return null;
    const rows = await this.prisma.$queryRawUnsafe<
      { id: string; version: number; data: Record<string, unknown> }[]
    >(
      `SELECT ${config.rowId} AS id, r."version" AS version, ${config.data} AS data
       FROM "${config.table}" r ${config.joins}
       WHERE ${this.ownerFilter(config)} AND ${config.rowId} = $2`,
      userId,
      id,
    );
    const row = rows[0];
    return row
      ? {
          entity,
          id: row.id,
          version: row.version,
          data: isoDates(
            row.data,
            (await this.dateColumns()).get(config.table),
          ),
        }
      : null;
  }

  private dates: Promise<
    Map<string, Map<string, 'date' | 'timestamp'>>
  > | null = null;

  /**
   * The date and timestamp columns of each table. `to_jsonb` writes a DATE
   * as "2026-11-29" and a timestamp without zone as "2026-11-29T18:00:00";
   * devices get both as ISO instants in UTC ("…T00:00:00.000Z"), the way
   * the API's GraphQL answers them.
   */
  private dateColumns(): Promise<
    Map<string, Map<string, 'date' | 'timestamp'>>
  > {
    this.dates ??= this.prisma
      .$queryRawUnsafe<{ table: string; column: string; type: string }[]>(
        `SELECT table_name AS table, column_name AS column, data_type AS type
         FROM information_schema.columns
         WHERE table_schema = current_schema()
           AND data_type IN ('date', 'timestamp without time zone', 'timestamp with time zone')`,
      )
      .then((columns) => {
        const out = new Map<string, Map<string, 'date' | 'timestamp'>>();
        for (const c of columns) {
          const table =
            out.get(c.table) ?? new Map<string, 'date' | 'timestamp'>();
          table.set(c.column, c.type === 'date' ? 'date' : 'timestamp');
          out.set(c.table, table);
        }
        return out;
      })
      .catch((error: unknown) => {
        this.dates = null;
        throw error;
      });
    return this.dates;
  }

  /** The highest transaction id whose deletions were cleaned up (0: none). */
  private async tombstoneFloor(): Promise<bigint> {
    const rows = await this.prisma.$queryRawUnsafe<{ floor: string }[]>(
      `SELECT "tombstoneFloor"::text AS floor FROM "SyncRetention" WHERE "id" = 1`,
    );
    return BigInt(rows[0]?.floor ?? '0');
  }

  private ownerFilter(config: SyncTableConfig): string {
    return config.includesGlobal
      ? `(${config.owner} = $1 OR ${config.owner} IS NULL)`
      : `${config.owner} = $1`;
  }

  private tablePage(
    config: SyncTableConfig,
    userId: string,
    cursor: Cursor,
    afterTxid: string | null,
    afterId: string | null,
    limit: number,
  ) {
    return this.prisma.$queryRawUnsafe<
      {
        id: string;
        txid: string;
        version: number;
        data: Record<string, unknown>;
        entity?: string;
      }[]
    >(
      `SELECT ${config.rowId} AS id, r."syncTxid"::text AS txid, r."version" AS version, ${config.data} AS data
       FROM "${config.table}" r ${config.joins}
       WHERE ${this.ownerFilter(config)}
         AND r."syncTxid" >= $2::bigint AND r."syncTxid" < $3::bigint
         AND ($4::bigint IS NULL OR (r."syncTxid", ${config.rowId}) > ($4::bigint, $5::text))
       ORDER BY r."syncTxid", ${config.rowId}
       LIMIT ${limit}`,
      userId,
      cursor.lo,
      cursor.hi,
      afterTxid,
      afterId,
    );
  }

  private tombstonePage(
    userId: string,
    cursor: Cursor,
    afterTxid: string | null,
    afterId: string | null,
    limit: number,
  ) {
    // The first download has nothing to delete yet.
    if (cursor.lo === '0') return Promise.resolve([]);
    return this.prisma.$queryRawUnsafe<
      {
        id: string;
        txid: string;
        version: number;
        entity: string;
        data?: never;
      }[]
    >(
      `SELECT r."rowId" AS id, r."entity" AS entity, r."version" AS version,
              lpad(r."syncTxid"::text, 20, '0') || ':' || lpad(r."id"::text, 20, '0') AS txid
       FROM "SyncTombstone" r
       WHERE (r."userId" = $1 OR (r."userId" IS NULL AND r."entity" IN ('Category', 'CategoryTranslation')))
         AND r."syncTxid" >= $2::bigint AND r."syncTxid" < $3::bigint
         AND ($4::text IS NULL OR lpad(r."syncTxid"::text, 20, '0') || ':' || lpad(r."id"::text, 20, '0') > $4::text)
       ORDER BY r."syncTxid", r."id"
       LIMIT ${limit}`,
      userId,
      cursor.lo,
      cursor.hi,
      afterTxid,
    );
  }
}

/** A row's date columns as ISO instants in UTC (see `dateColumns`). */
export function isoDates(
  data: Record<string, unknown>,
  columns: Map<string, 'date' | 'timestamp'> | undefined,
): Record<string, unknown> {
  if (!columns) return data;
  const out = { ...data };
  for (const [column, type] of columns) {
    const value = out[column];
    if (typeof value !== 'string') continue;
    if (type === 'date' && /^\d{4}-\d{2}-\d{2}$/.test(value)) {
      out[column] = `${value}T00:00:00.000Z`;
      continue;
    }
    // A timestamp without zone is UTC (Prisma writes it so).
    const zoned = /([zZ]|[+-]\d{2}:?\d{2})$/.test(value) ? value : `${value}Z`;
    const date = new Date(zoned);
    if (!Number.isNaN(date.getTime())) out[column] = date.toISOString();
  }
  return out;
}
