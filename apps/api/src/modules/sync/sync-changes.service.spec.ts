import { ValidationError } from '../../common/exceptions/graphql-error.exception';
import type { PrismaService } from '../../services/prisma.service';
import { SyncChangesService } from './sync-changes.service';

const DATABASE = '11111111-1111-4111-8111-111111111111';
const OTHER = '22222222-2222-4222-8222-222222222222';

const cursorOf = (value: Record<string, unknown>) =>
  Buffer.from(JSON.stringify(value)).toString('base64url');
const readCursor = (value: string) =>
  JSON.parse(Buffer.from(value, 'base64url').toString()) as Record<
    string,
    unknown
  >;

/** A database with no rows: only the bookkeeping queries answer. */
function setup(retention: { floor: string; databaseId: string | null }) {
  const query = jest.fn((sql: string) => {
    if (sql.includes('FROM "SyncRetention"'))
      return Promise.resolve([retention]);
    if (sql.includes('pg_snapshot_xmin'))
      return Promise.resolve([{ hi: '500' }]);
    return Promise.resolve([]);
  });
  const prisma = { $queryRawUnsafe: query } as unknown as PrismaService;
  return { service: new SyncChangesService(prisma), query };
}

describe('SyncChangesService cursor and database id', () => {
  it('puts the database id in the cursors it hands out', async () => {
    const { service } = setup({ floor: '0', databaseId: DATABASE });
    const page = await service.changes('user-1', null, 50);
    expect(page.reset).toBe(false);
    expect(page.hasMore).toBe(false);
    expect(readCursor(page.cursor)).toEqual({ lo: '500', d: DATABASE });
  });

  it('accepts a cursor from before the id existed and adds the id', async () => {
    const { service } = setup({ floor: '0', databaseId: DATABASE });
    const page = await service.changes('user-1', cursorOf({ lo: '300' }), 50);
    expect(page.reset).toBe(false);
    expect(readCursor(page.cursor)).toEqual({ lo: '500', d: DATABASE });
  });

  it('goes on with a cursor of the same database', async () => {
    const { service } = setup({ floor: '0', databaseId: DATABASE });
    const page = await service.changes(
      'user-1',
      cursorOf({ lo: '300', d: DATABASE }),
      50,
    );
    expect(page.reset).toBe(false);
    expect(readCursor(page.cursor)).toEqual({ lo: '500', d: DATABASE });
  });

  it('asks a cursor of another database to download everything again', async () => {
    const { service, query } = setup({ floor: '0', databaseId: DATABASE });
    const page = await service.changes(
      'user-1',
      cursorOf({ lo: '300', d: OTHER }),
      50,
    );
    expect(page).toMatchObject({ reset: true, rows: [], cursor: '' });
    // Nothing is read from the tables.
    expect(query).toHaveBeenCalledTimes(1);
  });

  it('also resets a first download cut short in another database', async () => {
    const { service } = setup({ floor: '0', databaseId: DATABASE });
    const page = await service.changes(
      'user-1',
      cursorOf({ lo: '0', hi: '200', e: 3, d: OTHER }),
      50,
    );
    expect(page.reset).toBe(true);
  });

  it('still resets a cursor behind the cleaned-up deletions', async () => {
    const { service } = setup({ floor: '400', databaseId: DATABASE });
    const page = await service.changes(
      'user-1',
      cursorOf({ lo: '300', d: DATABASE }),
      50,
    );
    expect(page.reset).toBe(true);
  });

  it('refuses a cursor whose database id is not text', async () => {
    const { service } = setup({ floor: '0', databaseId: DATABASE });
    await expect(
      service.changes('user-1', cursorOf({ lo: '300', d: 7 }), 50),
    ).rejects.toBeInstanceOf(ValidationError);
  });
});
