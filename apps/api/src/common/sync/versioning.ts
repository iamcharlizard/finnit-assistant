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
  'RecurringMatchSuggestion',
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
  'DebtChargeInstallment',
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

/** How to reach a row's owner, per table ("r" is the row). */
const OWNER: Partial<
  Record<SyncedTable, { key: string; owner: string; joins: string }>
> = {
  CreditCardTerms: {
    key: 'accountId',
    owner: 'p."userId"',
    joins: 'JOIN "Account" p ON p."id" = r."accountId"',
  },
  Transfer: {
    key: 'id',
    owner: 'p."userId"',
    joins: 'JOIN "Transaction" p ON p."id" = r."fromTxnId"',
  },
  Attachment: {
    key: 'id',
    owner: 'p."userId"',
    joins: 'JOIN "Transaction" p ON p."id" = r."transactionId"',
  },
  CategoryTranslation: {
    key: 'id',
    owner: 'p."userId"',
    joins: 'JOIN "Category" p ON p."id" = r."categoryId"',
  },
  RecurringOccurrence: {
    key: 'id',
    owner: 'p."userId"',
    joins: 'JOIN "RecurringExpense" p ON p."id" = r."recurringExpenseId"',
  },
  DebtCharge: {
    key: 'id',
    owner: 'p."userId"',
    joins: 'JOIN "Debt" p ON p."id" = r."debtId"',
  },
  DebtChargeInstallment: {
    key: 'id',
    owner: 'q."userId"',
    joins:
      'JOIN "DebtCharge" p ON p."id" = r."chargeId" JOIN "Debt" q ON q."id" = p."debtId"',
  },
  DebtPayment: {
    key: 'id',
    owner: 'p."userId"',
    joins: 'JOIN "Debt" p ON p."id" = r."debtId"',
  },
  DebtPaymentAllocation: {
    key: 'id',
    owner: 'q."userId"',
    joins:
      'JOIN "DebtPayment" p ON p."id" = r."paymentId" JOIN "Debt" q ON q."id" = p."debtId"',
  },
  BUDGET_CATEGORY: {
    key: 'id',
    owner: 'p."userId"',
    joins: 'JOIN "Budget" p ON p."id" = r."budgetId"',
  },
  GoalContribution: {
    key: 'id',
    owner: 'p."userId"',
    joins: 'JOIN "Goal" p ON p."id" = r."goalId"',
  },
  LinkedAccount: {
    key: 'id',
    owner: 'p."userId"',
    joins: 'JOIN "BankConnection" p ON p."id" = r."bankConnectionId"',
  },
  User: { key: 'id', owner: 'r."id"', joins: '' },
};

/** Tables whose rows are keyed by two columns: they have no single version to check. */
const COMPOSITE = new Set<SyncedTable>(['CategoryHidden', 'TransactionTag']);

function ownerOf(table: SyncedTable) {
  if (COMPOSITE.has(table))
    throw new Error(`${table} has no single-row version`);
  return OWNER[table] ?? { key: 'id', owner: 'r."userId"', joins: '' };
}

/**
 * Compare-and-set for edits and deletes: locks the user's row until the end
 * of the database transaction and checks it is still at the version the
 * caller saw. Someone else's row answers NOT_FOUND, as if it didn't exist,
 * before anything about its version is said. No `expected` (older apps,
 * admin jobs): no check, last write wins. Call it inside the transaction
 * that writes the row (`versionedCall`, or a service's own `$transaction`).
 */
export async function expectVersion(
  tx: Db,
  table: SyncedTable,
  id: string,
  expected: number | null | undefined,
  userId: string,
): Promise<void> {
  if (expected === null || expected === undefined) return;
  const { key, owner, joins } = ownerOf(table);
  const rows = await tx.$queryRawUnsafe<
    { version: number; owner: string | null }[]
  >(
    `SELECT r."version" AS version, ${owner} AS owner FROM "${table}" r ${joins} WHERE r."${key}" = $1 FOR UPDATE OF r`,
    id,
  );
  const row = rows[0];
  if (row && row.owner !== userId)
    throw new NotFoundError(`${table} not found`);
  if (!row) {
    if (await wasDeleted(tx, table, id, userId))
      throw new DeletedRowError(table, id);
    throw new NotFoundError(`${table} not found`);
  }
  if (row.version !== expected) {
    throw new StaleVersionError(table, id, row.version);
  }
}

/** The client `versionedCall` needs: the app's PrismaService. */
interface TransactionRunner {
  inTransaction<T>(work: (tx: Db) => Promise<T>): Promise<T>;
}

/**
 * Runs a service call after the version check, all in one database
 * transaction: every query the service makes through PrismaService joins
 * it, so nobody can write the row between the check and the write. Without
 * a version (older apps, jobs) the call runs as before.
 */
export async function versionedCall<T>(
  prisma: TransactionRunner,
  table: SyncedTable,
  id: string,
  userId: string,
  expected: number | null | undefined,
  work: () => Promise<T>,
): Promise<T> {
  if (expected === null || expected === undefined) return work();
  return prisma.inTransaction(async (tx) => {
    await expectVersion(tx, table, id, expected, userId);
    return work();
  });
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
  // Any user's deleted id stays retired (devices may still hold it).
  if (await wasDeletedByAnyone(db, table, id))
    throw new DeletedRowError(table, id);
  return 'new';
}

/** Whether the user's row with this id was deleted (another user's deletions say nothing). */
async function wasDeleted(
  db: Db,
  table: SyncedTable,
  id: string,
  userId: string,
): Promise<boolean> {
  const rows = await db.$queryRawUnsafe<unknown[]>(
    `SELECT 1 FROM "SyncTombstone" WHERE "entity" = $1 AND "rowId" = $2 AND "userId" = $3 LIMIT 1`,
    table,
    id,
    userId,
  );
  return rows.length > 0;
}

async function wasDeletedByAnyone(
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

/**
 * A second id the device chose inside one create (a transfer's sides, a
 * payment's movement): it must be a fresh UUID, never one in use or
 * deleted. The create itself is claimed by `claimClientId`, so a retry
 * returns before this runs.
 */
export async function freshClientId(
  db: Db,
  table: SyncedTable,
  id: string | null | undefined,
): Promise<string | undefined> {
  if (!id) return undefined;
  if (!UUID.test(id)) throw new ValidationError('The id must be a UUID');
  const { key } = ownerOf(table);
  const rows = await db.$queryRawUnsafe<unknown[]>(
    `SELECT 1 FROM "${table}" WHERE "${key}" = $1 LIMIT 1`,
    id,
  );
  if (rows.length > 0 || (await wasDeletedByAnyone(db, table, id))) {
    throw new ValidationError('That id is taken');
  }
  return id;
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
  userId: string,
  expected: number | null | undefined,
  write: (db: Db) => Promise<T>,
): Promise<T> {
  if (expected === null || expected === undefined) return write(prisma);
  return prisma.$transaction(async (tx) => {
    await expectVersion(tx, table, id, expected, userId);
    return write(tx);
  });
}

/** A row's version now (after a write), or null when it's gone or has no single version. */
export async function rowVersion(
  db: Db,
  table: SyncedTable,
  id: string,
): Promise<number | null> {
  if (COMPOSITE.has(table)) return null;
  const { key } = ownerOf(table);
  const rows = await db.$queryRawUnsafe<{ version: number }[]>(
    `SELECT "version" AS version FROM "${table}" WHERE "${key}" = $1`,
    id,
  );
  return rows[0]?.version ?? null;
}

/** Whether a name is one of the synced tables. */
export function isSyncedTable(name: string): name is SyncedTable {
  return (SYNCED_TABLES as readonly string[]).includes(name);
}
