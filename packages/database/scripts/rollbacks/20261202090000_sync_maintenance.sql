-- Rollback of 20261202090000_sync_maintenance.
-- Usage: psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f scripts/rollbacks/20261202090000_sync_maintenance.sql
BEGIN;

DROP TABLE IF EXISTS "SyncRetention";
DROP INDEX IF EXISTS "Account_userId_syncTxid_idx";
CREATE INDEX IF NOT EXISTS "Account_syncTxid_idx" ON "Account" ("syncTxid");
DROP INDEX IF EXISTS "Category_userId_syncTxid_idx";
CREATE INDEX IF NOT EXISTS "Category_syncTxid_idx" ON "Category" ("syncTxid");
DROP INDEX IF EXISTS "CategoryHidden_userId_syncTxid_idx";
CREATE INDEX IF NOT EXISTS "CategoryHidden_syncTxid_idx" ON "CategoryHidden" ("syncTxid");
DROP INDEX IF EXISTS "Transaction_userId_syncTxid_idx";
CREATE INDEX IF NOT EXISTS "Transaction_syncTxid_idx" ON "Transaction" ("syncTxid");
DROP INDEX IF EXISTS "TransferSuggestion_userId_syncTxid_idx";
CREATE INDEX IF NOT EXISTS "TransferSuggestion_syncTxid_idx" ON "TransferSuggestion" ("syncTxid");
DROP INDEX IF EXISTS "DuplicateSuggestion_userId_syncTxid_idx";
CREATE INDEX IF NOT EXISTS "DuplicateSuggestion_syncTxid_idx" ON "DuplicateSuggestion" ("syncTxid");
DROP INDEX IF EXISTS "MerchantAlias_userId_syncTxid_idx";
CREATE INDEX IF NOT EXISTS "MerchantAlias_syncTxid_idx" ON "MerchantAlias" ("syncTxid");
DROP INDEX IF EXISTS "MerchantRule_userId_syncTxid_idx";
CREATE INDEX IF NOT EXISTS "MerchantRule_syncTxid_idx" ON "MerchantRule" ("syncTxid");
DROP INDEX IF EXISTS "MerchantTaxId_userId_syncTxid_idx";
CREATE INDEX IF NOT EXISTS "MerchantTaxId_syncTxid_idx" ON "MerchantTaxId" ("syncTxid");
DROP INDEX IF EXISTS "RecurringExpense_userId_syncTxid_idx";
CREATE INDEX IF NOT EXISTS "RecurringExpense_syncTxid_idx" ON "RecurringExpense" ("syncTxid");
DROP INDEX IF EXISTS "RecurringEssentialProfile_userId_syncTxid_idx";
CREATE INDEX IF NOT EXISTS "RecurringEssentialProfile_syncTxid_idx" ON "RecurringEssentialProfile" ("syncTxid");
DROP INDEX IF EXISTS "RecurringSuggestionState_userId_syncTxid_idx";
CREATE INDEX IF NOT EXISTS "RecurringSuggestionState_syncTxid_idx" ON "RecurringSuggestionState" ("syncTxid");
DROP INDEX IF EXISTS "Budget_userId_syncTxid_idx";
CREATE INDEX IF NOT EXISTS "Budget_syncTxid_idx" ON "Budget" ("syncTxid");
DROP INDEX IF EXISTS "Goal_userId_syncTxid_idx";
CREATE INDEX IF NOT EXISTS "Goal_syncTxid_idx" ON "Goal" ("syncTxid");
DROP INDEX IF EXISTS "Debt_userId_syncTxid_idx";
CREATE INDEX IF NOT EXISTS "Debt_syncTxid_idx" ON "Debt" ("syncTxid");
DROP INDEX IF EXISTS "Contact_userId_syncTxid_idx";
CREATE INDEX IF NOT EXISTS "Contact_syncTxid_idx" ON "Contact" ("syncTxid");
DROP INDEX IF EXISTS "Notification_userId_syncTxid_idx";
CREATE INDEX IF NOT EXISTS "Notification_syncTxid_idx" ON "Notification" ("syncTxid");
DROP INDEX IF EXISTS "Tag_userId_syncTxid_idx";
CREATE INDEX IF NOT EXISTS "Tag_syncTxid_idx" ON "Tag" ("syncTxid");
DROP INDEX IF EXISTS "BankConnection_userId_syncTxid_idx";
CREATE INDEX IF NOT EXISTS "BankConnection_syncTxid_idx" ON "BankConnection" ("syncTxid");
DROP INDEX IF EXISTS "StatementImport_userId_syncTxid_idx";
CREATE INDEX IF NOT EXISTS "StatementImport_syncTxid_idx" ON "StatementImport" ("syncTxid");
DROP INDEX IF EXISTS "ReceiptImport_userId_syncTxid_idx";
CREATE INDEX IF NOT EXISTS "ReceiptImport_syncTxid_idx" ON "ReceiptImport" ("syncTxid");
DROP INDEX IF EXISTS "ScreenshotImport_userId_syncTxid_idx";
CREATE INDEX IF NOT EXISTS "ScreenshotImport_syncTxid_idx" ON "ScreenshotImport" ("syncTxid");

DROP INDEX IF EXISTS "SyncTombstone_entity_rowId_idx";
DROP INDEX IF EXISTS "SyncTombstone_deletedAt_idx";
DROP INDEX IF EXISTS "SyncOperation_userId_entity_entityId_idx";
DROP INDEX IF EXISTS "SyncOperation_receivedAt_idx";

CREATE OR REPLACE FUNCTION finnit_sync_bump() RETURNS trigger AS $$
BEGIN
  IF to_jsonb(NEW) - 'version' - 'syncTxid' - 'updatedAt' IS DISTINCT FROM to_jsonb(OLD) - 'version' - 'syncTxid' - 'updatedAt' THEN
    NEW."version" := OLD."version" + 1;
    NEW."syncTxid" := pg_current_xact_id()::text::bigint;
    NEW."updatedAt" := CURRENT_TIMESTAMP;
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE OR REPLACE FUNCTION finnit_sync_tombstone_categorytranslation() RETURNS trigger AS $$
DECLARE owner TEXT;
BEGIN
  owner := (SELECT p."userId" FROM "Category" p WHERE p."id" = OLD."categoryId");
  IF owner IS NULL THEN RETURN OLD; END IF;
  INSERT INTO "SyncTombstone" ("userId", "entity", "rowId", "version")
    VALUES (owner, 'CategoryTranslation', OLD."id", OLD."version");
  RETURN OLD;
END;
$$ LANGUAGE plpgsql;

CREATE OR REPLACE FUNCTION finnit_sync_tombstone_user() RETURNS trigger AS $$
DECLARE owner TEXT;
BEGIN
  owner := OLD."id";
  INSERT INTO "SyncTombstone" ("userId", "entity", "rowId", "version")
    VALUES (owner, 'User', OLD."id", OLD."version");
  RETURN OLD;
END;
$$ LANGUAGE plpgsql;
CREATE TRIGGER "User_sync_tombstone" AFTER DELETE ON "User" FOR EACH ROW EXECUTE FUNCTION finnit_sync_tombstone_user();

DELETE FROM "_prisma_migrations" WHERE "migration_name" = '20261202090000_sync_maintenance';
COMMIT;
