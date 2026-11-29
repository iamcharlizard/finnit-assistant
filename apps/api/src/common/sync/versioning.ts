import { Prisma } from '@finnit/database';

import {
  DeletedRowError,
  ForbiddenError,
  NotFoundError,
  StaleVersionError,
  ValidationError,
} from '../exceptions/graphql-error.exception';

/** Tables the devices keep offline (they have version / syncTxid columns). */
export const SYNCED_TABLES = [
  'User',
  'Account',
  'CreditCardTerms',
  'Category',
  'CategoryHidden',
  'CategoryTranslation',
  'Transaction',
  'Transfer',
  'TransferSuggestion',
  'DuplicateSuggestion',
  'MerchantAlias',
  'MerchantRule',
  'MerchantTaxId',
  'Attachment',
  'RecurringExpense',
  'RecurringOccurrence',
  'RecurringEssentialProfile',
  'RecurringSuggestionState',
  'Budget',
  'BUDGET_CATEGORY',
  'Goal',
  'GoalContribution',
  'Debt',
  'Contact',
  'DebtCharge',
  'DebtPayment',
  'DebtPaymentAllocation',
  'Notification',
  'Tag',
  'TransactionTag',
  'BankConnection',
  'LinkedAccount',
  'StatementImport',
  'ReceiptImport',
  'ScreenshotImport',
] as const;

export type SyncedTable = (typeof SYNCED_TABLES)[number];

type Db = Prisma.TransactionClient;

/** What a sync-aware write may carry: the version the caller saw and when the device wrote it. */
export interface SyncWrite {
  expectedVersion?: number | null;
  clientWrittenAt?: Date;
}

const UUID =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

/**
 * Compare-and-set for edits and deletes: locks the row until the end of the
 * database transaction and checks it is still at the version the caller
 * saw. No `expected` (older apps, admin jobs): no check, last write wins.
 * Call it inside the `$transaction` that writes the row.
 */
export async function expectVersion(
  tx: Db,
  table: SyncedTable,
  id: string,
  expected: number | null | undefined,
): Promise<void> {
  if (expected === null || expected === undefined) return;
  const rows = await tx.$queryRawUnsafe<{ version: number }[]>(
    `SELECT "version" FROM "${table}" WHERE "id" = $1 FOR UPDATE`,
    id,
  );
  const row = rows[0];
  if (!row) {
    if (await wasDeleted(tx, table, id)) throw new DeletedRowError(table, id);
    throw new NotFoundError(`${table} not found`);
  }
  if (row.version !== expected) {
    throw new StaleVersionError(table, id, row.version);
  }
}

/**
 * A create with an id the device chose (offline): 'new' when nobody has it,
 * 'exists' when this user already created it (a retried push: return that
 * row, don't create or move balances again). Another user's id, a deleted
 * row's id or a malformed id is rejected.
 */
export async function claimClientId(
  db: Db,
  table: SyncedTable,
  id: string | null | undefined,
  userId: string,
  /** For tables without "userId": SQL returning the owner as "owner" for $1. */
  ownerSql = `SELECT "userId" AS owner FROM "${table}" WHERE "id" = $1`,
): Promise<'new' | 'exists'> {
  if (!id) return 'new';
  if (!UUID.test(id)) throw new ValidationError('The id must be a UUID');
  const rows = await db.$queryRawUnsafe<{ owner: string | null }[]>(
    ownerSql,
    id,
  );
  const row = rows[0];
  if (row) {
    if (row.owner !== userId) throw new ForbiddenError('That id is taken');
    return 'exists';
  }
  if (await wasDeleted(db, table, id)) throw new DeletedRowError(table, id);
  return 'new';
}

async function wasDeleted(
  db: Db,
  table: SyncedTable,
  id: string,
): Promise<boolean> {
  const rows = await db.$queryRawUnsafe<unknown[]>(
    `SELECT 1 FROM "SyncTombstone" WHERE "entity" = $1 AND "rowId" = $2 LIMIT 1`,
    table,
    id,
  );
  return rows.length > 0;
}

/** `{ id }` for a Prisma create when the device chose it, else nothing. */
export function withClientId(id: string | null | undefined): { id?: string } {
  return id ? { id } : {};
}

/** `{ clientUpdatedAt }` when a device wrote it (offline sync audit), else nothing. */
export function clientStamp(at: Date | null | undefined): {
  clientUpdatedAt?: Date;
} {
  return at ? { clientUpdatedAt: at } : {};
}

/**
 * Runs a write after the version check, in one database transaction when
 * there is a version to check; without one (older apps, jobs) it runs as
 * before, on the client it's given.
 */
export async function versioned<T>(
  prisma: { $transaction<R>(fn: (tx: Db) => Promise<R>): Promise<R> } & Db,
  table: SyncedTable,
  id: string,
  expected: number | null | undefined,
  write: (db: Db) => Promise<T>,
): Promise<T> {
  if (expected === null || expected === undefined) return write(prisma);
  return prisma.$transaction(async (tx) => {
    await expectVersion(tx, table, id, expected);
    return write(tx);
  });
}
