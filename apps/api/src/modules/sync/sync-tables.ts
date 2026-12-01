import type { SyncedTable } from '../../common/sync/versioning';

/**
 * How each synced table reaches its owner and what of it leaves the server.
 * `row` is the table's alias in the SQL ("r"); joins name the parents.
 */
export interface SyncTableConfig {
  table: SyncedTable;
  /** The row's id as SQL (composite keys joined by ':', as tombstones store them). */
  rowId: string;
  /** Joins from "r" up to the owner, and the owner's column. */
  joins: string;
  owner: string;
  /** Also rows shared by everyone (the global category catalog). */
  includesGlobal?: boolean;
  /** The row as JSON, minus what never leaves the server. */
  data: string;
}

const minus = (...columns: string[]) =>
  `to_jsonb(r) - 'syncTxid'${columns.map((c) => ` - '${c}'`).join('')}`;

const self = (table: SyncedTable, ...hidden: string[]): SyncTableConfig => ({
  table,
  rowId: 'r."id"',
  joins: '',
  owner: 'r."userId"',
  data: minus(...hidden),
});

const child = (
  table: SyncedTable,
  joins: string,
  owner: string,
  ...hidden: string[]
): SyncTableConfig => ({
  table,
  rowId: 'r."id"',
  joins,
  owner,
  data: minus(...hidden),
});

/**
 * In pull order: parents before children, so a device can apply each page
 * as it comes.
 */
export const SYNC_TABLES: SyncTableConfig[] = [
  {
    table: 'User',
    rowId: 'r."id"',
    joins: '',
    owner: 'r."id"',
    // Only the profile the app shows; never secrets.
    data: `jsonb_build_object(
      'id', r."id", 'name', r."name", 'email', r."email", 'locale', r."locale",
      'googlePictureUrl', r."googlePictureUrl", 'avatarKey', r."avatarKey",
      'avatarUpdatedAt', r."avatarUpdatedAt", 'hasPrivacyPin', r."privacyPinHash" IS NOT NULL,
      'version', r."version", 'updatedAt', r."updatedAt")`,
  },
  {
    ...self('Category'),
    includesGlobal: true,
  },
  {
    ...child(
      'CategoryTranslation',
      'JOIN "Category" p ON p."id" = r."categoryId"',
      'p."userId"',
    ),
    includesGlobal: true,
  },
  {
    table: 'CategoryHidden',
    rowId: `r."userId"||':'||r."categoryId"`,
    joins: '',
    owner: 'r."userId"',
    data: minus(),
  },
  self('Contact'),
  self('Account'),
  {
    ...child(
      'CreditCardTerms',
      'JOIN "Account" p ON p."id" = r."accountId"',
      'p."userId"',
    ),
    // Keyed by its account.
    rowId: 'r."accountId"',
  },
  {
    ...self('MerchantAlias'),
    // A private or protected rule's text says what it hides.
    data: `${minus('pattern')} || jsonb_build_object('pattern',
      CASE WHEN r."isPrivate" OR r."isProtected" THEN NULL ELSE r."pattern" END)`,
  },
  self('MerchantRule'),
  self('MerchantTaxId'),
  self('Tag'),
  self('Debt'),
  self('RecurringExpense'),
  child(
    'RecurringOccurrence',
    'JOIN "RecurringExpense" p ON p."id" = r."recurringExpenseId"',
    'p."userId"',
  ),
  {
    ...self('Transaction'),
    joins: 'LEFT JOIN "MerchantAlias" a ON a."id" = r."aliasId"',
    // A private movement's bank text and notes never reach the device.
    data: `${minus('description', 'merchantName', 'notes')} || (
      CASE WHEN r."isPrivate" OR COALESCE(a."isPrivate", false) OR COALESCE(a."isProtected", false)
      THEN jsonb_build_object('description', NULL, 'merchantName', NULL, 'notes', NULL, 'privateHidden', true)
      ELSE jsonb_build_object('description', r."description", 'merchantName', r."merchantName",
        'notes', r."notes", 'privateHidden', false) END)`,
  },
  child(
    'Transfer',
    'JOIN "Transaction" p ON p."id" = r."fromTxnId"',
    'p."userId"',
  ),
  {
    ...child(
      'Attachment',
      'JOIN "Transaction" p ON p."id" = r."transactionId" LEFT JOIN "MerchantAlias" a ON a."id" = p."aliasId"',
      'p."userId"',
    ),
    // A private movement's file names can say what it was ("ticket-oxxo.jpg").
    data: `${minus('fileKey', 'fileUrl', 'fileName')} || jsonb_build_object('fileName',
      CASE WHEN p."isPrivate" OR COALESCE(a."isPrivate", false) OR COALESCE(a."isProtected", false)
      THEN NULL ELSE r."fileName" END)`,
  },
  {
    table: 'TransactionTag',
    rowId: `r."transactionId"||':'||r."tagId"`,
    joins: 'JOIN "Transaction" p ON p."id" = r."transactionId"',
    owner: 'p."userId"',
    data: minus(),
  },
  self('TransferSuggestion'),
  self('RecurringMatchSuggestion'),
  self('DuplicateSuggestion'),
  child('DebtCharge', 'JOIN "Debt" p ON p."id" = r."debtId"', 'p."userId"'),
  child(
    'DebtChargeInstallment',
    'JOIN "DebtCharge" p ON p."id" = r."chargeId" JOIN "Debt" q ON q."id" = p."debtId"',
    'q."userId"',
  ),
  child('DebtPayment', 'JOIN "Debt" p ON p."id" = r."debtId"', 'p."userId"'),
  child(
    'DebtPaymentAllocation',
    'JOIN "DebtPayment" p ON p."id" = r."paymentId" JOIN "Debt" q ON q."id" = p."debtId"',
    'q."userId"',
  ),
  // One per user, keyed by it.
  { ...self('RecurringEssentialProfile'), rowId: 'r."userId"' },
  // The AI's names come from the bank text of the movements it read, which
  // may be private; the phone doesn't use them (suggestions are online).
  self('RecurringSuggestionState', 'aiName', 'aiLenderName'),
  self('Budget'),
  child(
    'BUDGET_CATEGORY',
    'JOIN "Budget" p ON p."id" = r."budgetId"',
    'p."userId"',
  ),
  self('Goal'),
  child(
    'GoalContribution',
    'JOIN "Goal" p ON p."id" = r."goalId"',
    'p."userId"',
  ),
  self('Notification'),
  self(
    'BankConnection',
    'providerItemId',
    'providerUserId',
    'transactionsCursor',
  ),
  child(
    'LinkedAccount',
    'JOIN "BankConnection" p ON p."id" = r."bankConnectionId"',
    'p."userId"',
    'providerAccountId',
  ),
  self('StatementImport', 'fileKey', 'fileHash', 'rawExtraction'),
  self('ReceiptImport', 'fileKey', 'fileHash', 'ocrText', 'rawExtraction'),
  self('ScreenshotImport', 'fileKey', 'fileHash', 'ocrText', 'rawExtraction'),
];

export const SYNC_TABLE_BY_NAME = new Map(SYNC_TABLES.map((c) => [c.table, c]));
