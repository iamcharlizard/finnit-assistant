-- Offline sync upkeep: per-user pull indexes, lookups by deleted id and by
-- device change, the retention floor (deletions older than it were cleaned
-- up; a device behind it downloads everything again), a cheaper version
-- trigger, tombstones for global category translations, and no tombstone
-- for deleted users (nobody pulls them).
-- Rollback: ../../../scripts/rollbacks/20261202090000_sync_maintenance.sql
BEGIN;

CREATE TABLE "SyncRetention" (
  "id" INTEGER PRIMARY KEY CHECK ("id" = 1),
  "tombstoneFloor" BIGINT NOT NULL DEFAULT 0,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
INSERT INTO "SyncRetention" ("id") VALUES (1);

-- A user's changes since a cursor: (userId, syncTxid) instead of syncTxid alone.
DROP INDEX IF EXISTS "Account_syncTxid_idx";
CREATE INDEX "Account_userId_syncTxid_idx" ON "Account" ("userId", "syncTxid");
DROP INDEX IF EXISTS "Category_syncTxid_idx";
CREATE INDEX "Category_userId_syncTxid_idx" ON "Category" ("userId", "syncTxid");
DROP INDEX IF EXISTS "CategoryHidden_syncTxid_idx";
CREATE INDEX "CategoryHidden_userId_syncTxid_idx" ON "CategoryHidden" ("userId", "syncTxid");
DROP INDEX IF EXISTS "Transaction_syncTxid_idx";
CREATE INDEX "Transaction_userId_syncTxid_idx" ON "Transaction" ("userId", "syncTxid");
DROP INDEX IF EXISTS "TransferSuggestion_syncTxid_idx";
CREATE INDEX "TransferSuggestion_userId_syncTxid_idx" ON "TransferSuggestion" ("userId", "syncTxid");
DROP INDEX IF EXISTS "DuplicateSuggestion_syncTxid_idx";
CREATE INDEX "DuplicateSuggestion_userId_syncTxid_idx" ON "DuplicateSuggestion" ("userId", "syncTxid");
DROP INDEX IF EXISTS "MerchantAlias_syncTxid_idx";
CREATE INDEX "MerchantAlias_userId_syncTxid_idx" ON "MerchantAlias" ("userId", "syncTxid");
DROP INDEX IF EXISTS "MerchantRule_syncTxid_idx";
CREATE INDEX "MerchantRule_userId_syncTxid_idx" ON "MerchantRule" ("userId", "syncTxid");
DROP INDEX IF EXISTS "MerchantTaxId_syncTxid_idx";
CREATE INDEX "MerchantTaxId_userId_syncTxid_idx" ON "MerchantTaxId" ("userId", "syncTxid");
DROP INDEX IF EXISTS "RecurringExpense_syncTxid_idx";
CREATE INDEX "RecurringExpense_userId_syncTxid_idx" ON "RecurringExpense" ("userId", "syncTxid");
DROP INDEX IF EXISTS "RecurringEssentialProfile_syncTxid_idx";
CREATE INDEX "RecurringEssentialProfile_userId_syncTxid_idx" ON "RecurringEssentialProfile" ("userId", "syncTxid");
DROP INDEX IF EXISTS "RecurringSuggestionState_syncTxid_idx";
CREATE INDEX "RecurringSuggestionState_userId_syncTxid_idx" ON "RecurringSuggestionState" ("userId", "syncTxid");
DROP INDEX IF EXISTS "Budget_syncTxid_idx";
CREATE INDEX "Budget_userId_syncTxid_idx" ON "Budget" ("userId", "syncTxid");
DROP INDEX IF EXISTS "Goal_syncTxid_idx";
CREATE INDEX "Goal_userId_syncTxid_idx" ON "Goal" ("userId", "syncTxid");
DROP INDEX IF EXISTS "Debt_syncTxid_idx";
CREATE INDEX "Debt_userId_syncTxid_idx" ON "Debt" ("userId", "syncTxid");
DROP INDEX IF EXISTS "Contact_syncTxid_idx";
CREATE INDEX "Contact_userId_syncTxid_idx" ON "Contact" ("userId", "syncTxid");
DROP INDEX IF EXISTS "Notification_syncTxid_idx";
CREATE INDEX "Notification_userId_syncTxid_idx" ON "Notification" ("userId", "syncTxid");
DROP INDEX IF EXISTS "Tag_syncTxid_idx";
CREATE INDEX "Tag_userId_syncTxid_idx" ON "Tag" ("userId", "syncTxid");
DROP INDEX IF EXISTS "BankConnection_syncTxid_idx";
CREATE INDEX "BankConnection_userId_syncTxid_idx" ON "BankConnection" ("userId", "syncTxid");
DROP INDEX IF EXISTS "StatementImport_syncTxid_idx";
CREATE INDEX "StatementImport_userId_syncTxid_idx" ON "StatementImport" ("userId", "syncTxid");
DROP INDEX IF EXISTS "ReceiptImport_syncTxid_idx";
CREATE INDEX "ReceiptImport_userId_syncTxid_idx" ON "ReceiptImport" ("userId", "syncTxid");
DROP INDEX IF EXISTS "ScreenshotImport_syncTxid_idx";
CREATE INDEX "ScreenshotImport_userId_syncTxid_idx" ON "ScreenshotImport" ("userId", "syncTxid");

-- "Was this id deleted?" (creates with a device's id) and cleanup by age.
CREATE INDEX "SyncTombstone_entity_rowId_idx" ON "SyncTombstone" ("entity", "rowId");
CREATE INDEX "SyncTombstone_deletedAt_idx" ON "SyncTombstone" ("deletedAt");
-- A row's last change by a device (its own edits in a row are not conflicts) and cleanup by age.
CREATE INDEX "SyncOperation_userId_entity_entityId_idx" ON "SyncOperation" ("userId", "entity", "entityId");
CREATE INDEX "SyncOperation_receivedAt_idx" ON "SyncOperation" ("receivedAt");

-- Cheaper on writes that change nothing (bulk updates of the bank sync).
CREATE OR REPLACE FUNCTION finnit_sync_bump() RETURNS trigger AS $$
BEGIN
  IF NEW IS NOT DISTINCT FROM OLD THEN
    RETURN NEW;
  END IF;
  IF to_jsonb(NEW) - 'version' - 'syncTxid' - 'updatedAt' IS DISTINCT FROM to_jsonb(OLD) - 'version' - 'syncTxid' - 'updatedAt' THEN
    NEW."version" := OLD."version" + 1;
    NEW."syncTxid" := pg_current_xact_id()::text::bigint;
    NEW."updatedAt" := CURRENT_TIMESTAMP;
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- A global category's translation deleted: recorded for everyone (userId
-- NULL); only a cascade from its category (gone already) is skipped.
CREATE OR REPLACE FUNCTION finnit_sync_tombstone_categorytranslation() RETURNS trigger AS $$
DECLARE owner TEXT;
BEGIN
  SELECT p."userId" INTO owner FROM "Category" p WHERE p."id" = OLD."categoryId";
  IF NOT FOUND THEN RETURN OLD; END IF;
  INSERT INTO "SyncTombstone" ("userId", "entity", "rowId", "version")
    VALUES (owner, 'CategoryTranslation', OLD."id", OLD."version");
  RETURN OLD;
END;
$$ LANGUAGE plpgsql;

-- A deleted user's own tombstone helps no device.
DROP TRIGGER IF EXISTS "User_sync_tombstone" ON "User";
DROP FUNCTION IF EXISTS finnit_sync_tombstone_user();

COMMIT;
