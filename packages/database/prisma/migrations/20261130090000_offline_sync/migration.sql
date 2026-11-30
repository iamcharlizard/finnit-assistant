-- Offline sync: row versions, the transaction id of each write (the
-- devices' pull cursor), the device's write time, and a record of
-- every delete. Triggers keep them, so every write path (Prisma, raw
-- SQL, cascades) is covered. Additive: older API images keep working.
BEGIN;

CREATE TABLE "SyncTombstone" (
  "id" BIGSERIAL PRIMARY KEY,
  "userId" TEXT,
  "entity" TEXT NOT NULL,
  "rowId" TEXT NOT NULL,
  "version" INTEGER NOT NULL,
  "syncTxid" BIGINT NOT NULL DEFAULT (pg_current_xact_id()::text::bigint),
  "deletedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX "SyncTombstone_userId_syncTxid_idx" ON "SyncTombstone" ("userId", "syncTxid");

CREATE TABLE "SyncOperation" (
  "id" TEXT PRIMARY KEY,
  "userId" TEXT NOT NULL REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  "opId" TEXT NOT NULL,
  "deviceId" TEXT NOT NULL,
  "kind" TEXT NOT NULL,
  "entity" TEXT NOT NULL,
  "entityId" TEXT,
  "clientWrittenAt" TIMESTAMP(3) NOT NULL,
  "receivedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "status" TEXT NOT NULL,
  "result" JSONB NOT NULL
);
CREATE UNIQUE INDEX "SyncOperation_userId_opId_key" ON "SyncOperation" ("userId", "opId");

-- Bumps the version and the write's transaction id on every real change.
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

-- User
ALTER TABLE "User" ADD COLUMN "version" INTEGER NOT NULL DEFAULT 1;
ALTER TABLE "User" ADD COLUMN "syncTxid" BIGINT NOT NULL DEFAULT 0;
ALTER TABLE "User" ALTER COLUMN "syncTxid" SET DEFAULT (pg_current_xact_id()::text::bigint);
ALTER TABLE "User" ADD COLUMN "clientUpdatedAt" TIMESTAMP(3);
CREATE INDEX "User_syncTxid_idx" ON "User" ("syncTxid");
CREATE TRIGGER "User_sync_bump" BEFORE UPDATE ON "User" FOR EACH ROW EXECUTE FUNCTION finnit_sync_bump();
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

-- Account
ALTER TABLE "Account" ADD COLUMN "version" INTEGER NOT NULL DEFAULT 1;
ALTER TABLE "Account" ADD COLUMN "syncTxid" BIGINT NOT NULL DEFAULT 0;
ALTER TABLE "Account" ALTER COLUMN "syncTxid" SET DEFAULT (pg_current_xact_id()::text::bigint);
ALTER TABLE "Account" ADD COLUMN "clientUpdatedAt" TIMESTAMP(3);
CREATE INDEX "Account_syncTxid_idx" ON "Account" ("syncTxid");
CREATE TRIGGER "Account_sync_bump" BEFORE UPDATE ON "Account" FOR EACH ROW EXECUTE FUNCTION finnit_sync_bump();
CREATE OR REPLACE FUNCTION finnit_sync_tombstone_account() RETURNS trigger AS $$
DECLARE owner TEXT;
BEGIN
  owner := OLD."userId";
  INSERT INTO "SyncTombstone" ("userId", "entity", "rowId", "version")
    VALUES (owner, 'Account', OLD."id", OLD."version");
  RETURN OLD;
END;
$$ LANGUAGE plpgsql;
CREATE TRIGGER "Account_sync_tombstone" AFTER DELETE ON "Account" FOR EACH ROW EXECUTE FUNCTION finnit_sync_tombstone_account();

-- CreditCardTerms
ALTER TABLE "CreditCardTerms" ADD COLUMN "version" INTEGER NOT NULL DEFAULT 1;
ALTER TABLE "CreditCardTerms" ADD COLUMN "syncTxid" BIGINT NOT NULL DEFAULT 0;
ALTER TABLE "CreditCardTerms" ALTER COLUMN "syncTxid" SET DEFAULT (pg_current_xact_id()::text::bigint);
ALTER TABLE "CreditCardTerms" ADD COLUMN "clientUpdatedAt" TIMESTAMP(3);
CREATE INDEX "CreditCardTerms_syncTxid_idx" ON "CreditCardTerms" ("syncTxid");
CREATE TRIGGER "CreditCardTerms_sync_bump" BEFORE UPDATE ON "CreditCardTerms" FOR EACH ROW EXECUTE FUNCTION finnit_sync_bump();
CREATE OR REPLACE FUNCTION finnit_sync_tombstone_creditcardterms() RETURNS trigger AS $$
DECLARE owner TEXT;
BEGIN
  owner := (SELECT p."userId" FROM "Account" p WHERE p."id" = OLD."accountId");
  -- The parent went first (a cascade): its own record covers this row.
  IF owner IS NULL THEN RETURN OLD; END IF;
  INSERT INTO "SyncTombstone" ("userId", "entity", "rowId", "version")
    VALUES (owner, 'CreditCardTerms', OLD."accountId", OLD."version");
  RETURN OLD;
END;
$$ LANGUAGE plpgsql;
CREATE TRIGGER "CreditCardTerms_sync_tombstone" AFTER DELETE ON "CreditCardTerms" FOR EACH ROW EXECUTE FUNCTION finnit_sync_tombstone_creditcardterms();

-- Category
ALTER TABLE "Category" ADD COLUMN "version" INTEGER NOT NULL DEFAULT 1;
ALTER TABLE "Category" ADD COLUMN "syncTxid" BIGINT NOT NULL DEFAULT 0;
ALTER TABLE "Category" ALTER COLUMN "syncTxid" SET DEFAULT (pg_current_xact_id()::text::bigint);
ALTER TABLE "Category" ADD COLUMN "clientUpdatedAt" TIMESTAMP(3);
ALTER TABLE "Category" ADD COLUMN IF NOT EXISTS "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;
CREATE INDEX "Category_syncTxid_idx" ON "Category" ("syncTxid");
CREATE TRIGGER "Category_sync_bump" BEFORE UPDATE ON "Category" FOR EACH ROW EXECUTE FUNCTION finnit_sync_bump();
CREATE OR REPLACE FUNCTION finnit_sync_tombstone_category() RETURNS trigger AS $$
DECLARE owner TEXT;
BEGIN
  owner := OLD."userId";
  INSERT INTO "SyncTombstone" ("userId", "entity", "rowId", "version")
    VALUES (owner, 'Category', OLD."id", OLD."version");
  RETURN OLD;
END;
$$ LANGUAGE plpgsql;
CREATE TRIGGER "Category_sync_tombstone" AFTER DELETE ON "Category" FOR EACH ROW EXECUTE FUNCTION finnit_sync_tombstone_category();

-- CategoryHidden
ALTER TABLE "CategoryHidden" ADD COLUMN "version" INTEGER NOT NULL DEFAULT 1;
ALTER TABLE "CategoryHidden" ADD COLUMN "syncTxid" BIGINT NOT NULL DEFAULT 0;
ALTER TABLE "CategoryHidden" ALTER COLUMN "syncTxid" SET DEFAULT (pg_current_xact_id()::text::bigint);
ALTER TABLE "CategoryHidden" ADD COLUMN "clientUpdatedAt" TIMESTAMP(3);
ALTER TABLE "CategoryHidden" ADD COLUMN IF NOT EXISTS "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;
CREATE INDEX "CategoryHidden_syncTxid_idx" ON "CategoryHidden" ("syncTxid");
CREATE TRIGGER "CategoryHidden_sync_bump" BEFORE UPDATE ON "CategoryHidden" FOR EACH ROW EXECUTE FUNCTION finnit_sync_bump();
CREATE OR REPLACE FUNCTION finnit_sync_tombstone_categoryhidden() RETURNS trigger AS $$
DECLARE owner TEXT;
BEGIN
  owner := OLD."userId";
  INSERT INTO "SyncTombstone" ("userId", "entity", "rowId", "version")
    VALUES (owner, 'CategoryHidden', OLD."userId"||':'||OLD."categoryId", OLD."version");
  RETURN OLD;
END;
$$ LANGUAGE plpgsql;
CREATE TRIGGER "CategoryHidden_sync_tombstone" AFTER DELETE ON "CategoryHidden" FOR EACH ROW EXECUTE FUNCTION finnit_sync_tombstone_categoryhidden();

-- CategoryTranslation
ALTER TABLE "CategoryTranslation" ADD COLUMN "version" INTEGER NOT NULL DEFAULT 1;
ALTER TABLE "CategoryTranslation" ADD COLUMN "syncTxid" BIGINT NOT NULL DEFAULT 0;
ALTER TABLE "CategoryTranslation" ALTER COLUMN "syncTxid" SET DEFAULT (pg_current_xact_id()::text::bigint);
ALTER TABLE "CategoryTranslation" ADD COLUMN "clientUpdatedAt" TIMESTAMP(3);
CREATE INDEX "CategoryTranslation_syncTxid_idx" ON "CategoryTranslation" ("syncTxid");
CREATE TRIGGER "CategoryTranslation_sync_bump" BEFORE UPDATE ON "CategoryTranslation" FOR EACH ROW EXECUTE FUNCTION finnit_sync_bump();
CREATE OR REPLACE FUNCTION finnit_sync_tombstone_categorytranslation() RETURNS trigger AS $$
DECLARE owner TEXT;
BEGIN
  owner := (SELECT p."userId" FROM "Category" p WHERE p."id" = OLD."categoryId");
  -- The parent went first (a cascade): its own record covers this row.
  IF owner IS NULL THEN RETURN OLD; END IF;
  INSERT INTO "SyncTombstone" ("userId", "entity", "rowId", "version")
    VALUES (owner, 'CategoryTranslation', OLD."id", OLD."version");
  RETURN OLD;
END;
$$ LANGUAGE plpgsql;
CREATE TRIGGER "CategoryTranslation_sync_tombstone" AFTER DELETE ON "CategoryTranslation" FOR EACH ROW EXECUTE FUNCTION finnit_sync_tombstone_categorytranslation();

-- Transaction
ALTER TABLE "Transaction" ADD COLUMN "version" INTEGER NOT NULL DEFAULT 1;
ALTER TABLE "Transaction" ADD COLUMN "syncTxid" BIGINT NOT NULL DEFAULT 0;
ALTER TABLE "Transaction" ALTER COLUMN "syncTxid" SET DEFAULT (pg_current_xact_id()::text::bigint);
ALTER TABLE "Transaction" ADD COLUMN "clientUpdatedAt" TIMESTAMP(3);
CREATE INDEX "Transaction_syncTxid_idx" ON "Transaction" ("syncTxid");
CREATE TRIGGER "Transaction_sync_bump" BEFORE UPDATE ON "Transaction" FOR EACH ROW EXECUTE FUNCTION finnit_sync_bump();
CREATE OR REPLACE FUNCTION finnit_sync_tombstone_transaction() RETURNS trigger AS $$
DECLARE owner TEXT;
BEGIN
  owner := OLD."userId";
  INSERT INTO "SyncTombstone" ("userId", "entity", "rowId", "version")
    VALUES (owner, 'Transaction', OLD."id", OLD."version");
  RETURN OLD;
END;
$$ LANGUAGE plpgsql;
CREATE TRIGGER "Transaction_sync_tombstone" AFTER DELETE ON "Transaction" FOR EACH ROW EXECUTE FUNCTION finnit_sync_tombstone_transaction();

-- Transfer
ALTER TABLE "Transfer" ADD COLUMN "version" INTEGER NOT NULL DEFAULT 1;
ALTER TABLE "Transfer" ADD COLUMN "syncTxid" BIGINT NOT NULL DEFAULT 0;
ALTER TABLE "Transfer" ALTER COLUMN "syncTxid" SET DEFAULT (pg_current_xact_id()::text::bigint);
ALTER TABLE "Transfer" ADD COLUMN "clientUpdatedAt" TIMESTAMP(3);
ALTER TABLE "Transfer" ADD COLUMN IF NOT EXISTS "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;
CREATE INDEX "Transfer_syncTxid_idx" ON "Transfer" ("syncTxid");
CREATE TRIGGER "Transfer_sync_bump" BEFORE UPDATE ON "Transfer" FOR EACH ROW EXECUTE FUNCTION finnit_sync_bump();
CREATE OR REPLACE FUNCTION finnit_sync_tombstone_transfer() RETURNS trigger AS $$
DECLARE owner TEXT;
BEGIN
  owner := (SELECT p."userId" FROM "Transaction" p WHERE p."id" = OLD."fromTxnId");
  -- The parent went first (a cascade): its own record covers this row.
  IF owner IS NULL THEN RETURN OLD; END IF;
  INSERT INTO "SyncTombstone" ("userId", "entity", "rowId", "version")
    VALUES (owner, 'Transfer', OLD."id", OLD."version");
  RETURN OLD;
END;
$$ LANGUAGE plpgsql;
CREATE TRIGGER "Transfer_sync_tombstone" AFTER DELETE ON "Transfer" FOR EACH ROW EXECUTE FUNCTION finnit_sync_tombstone_transfer();

-- TransferSuggestion
ALTER TABLE "TransferSuggestion" ADD COLUMN "version" INTEGER NOT NULL DEFAULT 1;
ALTER TABLE "TransferSuggestion" ADD COLUMN "syncTxid" BIGINT NOT NULL DEFAULT 0;
ALTER TABLE "TransferSuggestion" ALTER COLUMN "syncTxid" SET DEFAULT (pg_current_xact_id()::text::bigint);
ALTER TABLE "TransferSuggestion" ADD COLUMN "clientUpdatedAt" TIMESTAMP(3);
CREATE INDEX "TransferSuggestion_syncTxid_idx" ON "TransferSuggestion" ("syncTxid");
CREATE TRIGGER "TransferSuggestion_sync_bump" BEFORE UPDATE ON "TransferSuggestion" FOR EACH ROW EXECUTE FUNCTION finnit_sync_bump();
CREATE OR REPLACE FUNCTION finnit_sync_tombstone_transfersuggestion() RETURNS trigger AS $$
DECLARE owner TEXT;
BEGIN
  owner := OLD."userId";
  INSERT INTO "SyncTombstone" ("userId", "entity", "rowId", "version")
    VALUES (owner, 'TransferSuggestion', OLD."id", OLD."version");
  RETURN OLD;
END;
$$ LANGUAGE plpgsql;
CREATE TRIGGER "TransferSuggestion_sync_tombstone" AFTER DELETE ON "TransferSuggestion" FOR EACH ROW EXECUTE FUNCTION finnit_sync_tombstone_transfersuggestion();

-- DuplicateSuggestion
ALTER TABLE "DuplicateSuggestion" ADD COLUMN "version" INTEGER NOT NULL DEFAULT 1;
ALTER TABLE "DuplicateSuggestion" ADD COLUMN "syncTxid" BIGINT NOT NULL DEFAULT 0;
ALTER TABLE "DuplicateSuggestion" ALTER COLUMN "syncTxid" SET DEFAULT (pg_current_xact_id()::text::bigint);
ALTER TABLE "DuplicateSuggestion" ADD COLUMN "clientUpdatedAt" TIMESTAMP(3);
ALTER TABLE "DuplicateSuggestion" ADD COLUMN IF NOT EXISTS "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;
CREATE INDEX "DuplicateSuggestion_syncTxid_idx" ON "DuplicateSuggestion" ("syncTxid");
CREATE TRIGGER "DuplicateSuggestion_sync_bump" BEFORE UPDATE ON "DuplicateSuggestion" FOR EACH ROW EXECUTE FUNCTION finnit_sync_bump();
CREATE OR REPLACE FUNCTION finnit_sync_tombstone_duplicatesuggestion() RETURNS trigger AS $$
DECLARE owner TEXT;
BEGIN
  owner := OLD."userId";
  INSERT INTO "SyncTombstone" ("userId", "entity", "rowId", "version")
    VALUES (owner, 'DuplicateSuggestion', OLD."id", OLD."version");
  RETURN OLD;
END;
$$ LANGUAGE plpgsql;
CREATE TRIGGER "DuplicateSuggestion_sync_tombstone" AFTER DELETE ON "DuplicateSuggestion" FOR EACH ROW EXECUTE FUNCTION finnit_sync_tombstone_duplicatesuggestion();

-- MerchantAlias
ALTER TABLE "MerchantAlias" ADD COLUMN "version" INTEGER NOT NULL DEFAULT 1;
ALTER TABLE "MerchantAlias" ADD COLUMN "syncTxid" BIGINT NOT NULL DEFAULT 0;
ALTER TABLE "MerchantAlias" ALTER COLUMN "syncTxid" SET DEFAULT (pg_current_xact_id()::text::bigint);
ALTER TABLE "MerchantAlias" ADD COLUMN "clientUpdatedAt" TIMESTAMP(3);
CREATE INDEX "MerchantAlias_syncTxid_idx" ON "MerchantAlias" ("syncTxid");
CREATE TRIGGER "MerchantAlias_sync_bump" BEFORE UPDATE ON "MerchantAlias" FOR EACH ROW EXECUTE FUNCTION finnit_sync_bump();
CREATE OR REPLACE FUNCTION finnit_sync_tombstone_merchantalias() RETURNS trigger AS $$
DECLARE owner TEXT;
BEGIN
  owner := OLD."userId";
  INSERT INTO "SyncTombstone" ("userId", "entity", "rowId", "version")
    VALUES (owner, 'MerchantAlias', OLD."id", OLD."version");
  RETURN OLD;
END;
$$ LANGUAGE plpgsql;
CREATE TRIGGER "MerchantAlias_sync_tombstone" AFTER DELETE ON "MerchantAlias" FOR EACH ROW EXECUTE FUNCTION finnit_sync_tombstone_merchantalias();

-- MerchantRule
ALTER TABLE "MerchantRule" ADD COLUMN "version" INTEGER NOT NULL DEFAULT 1;
ALTER TABLE "MerchantRule" ADD COLUMN "syncTxid" BIGINT NOT NULL DEFAULT 0;
ALTER TABLE "MerchantRule" ALTER COLUMN "syncTxid" SET DEFAULT (pg_current_xact_id()::text::bigint);
ALTER TABLE "MerchantRule" ADD COLUMN "clientUpdatedAt" TIMESTAMP(3);
CREATE INDEX "MerchantRule_syncTxid_idx" ON "MerchantRule" ("syncTxid");
CREATE TRIGGER "MerchantRule_sync_bump" BEFORE UPDATE ON "MerchantRule" FOR EACH ROW EXECUTE FUNCTION finnit_sync_bump();
CREATE OR REPLACE FUNCTION finnit_sync_tombstone_merchantrule() RETURNS trigger AS $$
DECLARE owner TEXT;
BEGIN
  owner := OLD."userId";
  INSERT INTO "SyncTombstone" ("userId", "entity", "rowId", "version")
    VALUES (owner, 'MerchantRule', OLD."id", OLD."version");
  RETURN OLD;
END;
$$ LANGUAGE plpgsql;
CREATE TRIGGER "MerchantRule_sync_tombstone" AFTER DELETE ON "MerchantRule" FOR EACH ROW EXECUTE FUNCTION finnit_sync_tombstone_merchantrule();

-- MerchantTaxId
ALTER TABLE "MerchantTaxId" ADD COLUMN "version" INTEGER NOT NULL DEFAULT 1;
ALTER TABLE "MerchantTaxId" ADD COLUMN "syncTxid" BIGINT NOT NULL DEFAULT 0;
ALTER TABLE "MerchantTaxId" ALTER COLUMN "syncTxid" SET DEFAULT (pg_current_xact_id()::text::bigint);
ALTER TABLE "MerchantTaxId" ADD COLUMN "clientUpdatedAt" TIMESTAMP(3);
CREATE INDEX "MerchantTaxId_syncTxid_idx" ON "MerchantTaxId" ("syncTxid");
CREATE TRIGGER "MerchantTaxId_sync_bump" BEFORE UPDATE ON "MerchantTaxId" FOR EACH ROW EXECUTE FUNCTION finnit_sync_bump();
CREATE OR REPLACE FUNCTION finnit_sync_tombstone_merchanttaxid() RETURNS trigger AS $$
DECLARE owner TEXT;
BEGIN
  owner := OLD."userId";
  INSERT INTO "SyncTombstone" ("userId", "entity", "rowId", "version")
    VALUES (owner, 'MerchantTaxId', OLD."id", OLD."version");
  RETURN OLD;
END;
$$ LANGUAGE plpgsql;
CREATE TRIGGER "MerchantTaxId_sync_tombstone" AFTER DELETE ON "MerchantTaxId" FOR EACH ROW EXECUTE FUNCTION finnit_sync_tombstone_merchanttaxid();

-- Attachment
ALTER TABLE "Attachment" ADD COLUMN "version" INTEGER NOT NULL DEFAULT 1;
ALTER TABLE "Attachment" ADD COLUMN "syncTxid" BIGINT NOT NULL DEFAULT 0;
ALTER TABLE "Attachment" ALTER COLUMN "syncTxid" SET DEFAULT (pg_current_xact_id()::text::bigint);
ALTER TABLE "Attachment" ADD COLUMN "clientUpdatedAt" TIMESTAMP(3);
ALTER TABLE "Attachment" ADD COLUMN IF NOT EXISTS "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;
CREATE INDEX "Attachment_syncTxid_idx" ON "Attachment" ("syncTxid");
CREATE TRIGGER "Attachment_sync_bump" BEFORE UPDATE ON "Attachment" FOR EACH ROW EXECUTE FUNCTION finnit_sync_bump();
CREATE OR REPLACE FUNCTION finnit_sync_tombstone_attachment() RETURNS trigger AS $$
DECLARE owner TEXT;
BEGIN
  owner := (SELECT p."userId" FROM "Transaction" p WHERE p."id" = OLD."transactionId");
  -- The parent went first (a cascade): its own record covers this row.
  IF owner IS NULL THEN RETURN OLD; END IF;
  INSERT INTO "SyncTombstone" ("userId", "entity", "rowId", "version")
    VALUES (owner, 'Attachment', OLD."id", OLD."version");
  RETURN OLD;
END;
$$ LANGUAGE plpgsql;
CREATE TRIGGER "Attachment_sync_tombstone" AFTER DELETE ON "Attachment" FOR EACH ROW EXECUTE FUNCTION finnit_sync_tombstone_attachment();

-- RecurringExpense
ALTER TABLE "RecurringExpense" ADD COLUMN "version" INTEGER NOT NULL DEFAULT 1;
ALTER TABLE "RecurringExpense" ADD COLUMN "syncTxid" BIGINT NOT NULL DEFAULT 0;
ALTER TABLE "RecurringExpense" ALTER COLUMN "syncTxid" SET DEFAULT (pg_current_xact_id()::text::bigint);
ALTER TABLE "RecurringExpense" ADD COLUMN "clientUpdatedAt" TIMESTAMP(3);
CREATE INDEX "RecurringExpense_syncTxid_idx" ON "RecurringExpense" ("syncTxid");
CREATE TRIGGER "RecurringExpense_sync_bump" BEFORE UPDATE ON "RecurringExpense" FOR EACH ROW EXECUTE FUNCTION finnit_sync_bump();
CREATE OR REPLACE FUNCTION finnit_sync_tombstone_recurringexpense() RETURNS trigger AS $$
DECLARE owner TEXT;
BEGIN
  owner := OLD."userId";
  INSERT INTO "SyncTombstone" ("userId", "entity", "rowId", "version")
    VALUES (owner, 'RecurringExpense', OLD."id", OLD."version");
  RETURN OLD;
END;
$$ LANGUAGE plpgsql;
CREATE TRIGGER "RecurringExpense_sync_tombstone" AFTER DELETE ON "RecurringExpense" FOR EACH ROW EXECUTE FUNCTION finnit_sync_tombstone_recurringexpense();

-- RecurringOccurrence
ALTER TABLE "RecurringOccurrence" ADD COLUMN "version" INTEGER NOT NULL DEFAULT 1;
ALTER TABLE "RecurringOccurrence" ADD COLUMN "syncTxid" BIGINT NOT NULL DEFAULT 0;
ALTER TABLE "RecurringOccurrence" ALTER COLUMN "syncTxid" SET DEFAULT (pg_current_xact_id()::text::bigint);
ALTER TABLE "RecurringOccurrence" ADD COLUMN "clientUpdatedAt" TIMESTAMP(3);
CREATE INDEX "RecurringOccurrence_syncTxid_idx" ON "RecurringOccurrence" ("syncTxid");
CREATE TRIGGER "RecurringOccurrence_sync_bump" BEFORE UPDATE ON "RecurringOccurrence" FOR EACH ROW EXECUTE FUNCTION finnit_sync_bump();
CREATE OR REPLACE FUNCTION finnit_sync_tombstone_recurringoccurrence() RETURNS trigger AS $$
DECLARE owner TEXT;
BEGIN
  owner := (SELECT p."userId" FROM "RecurringExpense" p WHERE p."id" = OLD."recurringExpenseId");
  -- The parent went first (a cascade): its own record covers this row.
  IF owner IS NULL THEN RETURN OLD; END IF;
  INSERT INTO "SyncTombstone" ("userId", "entity", "rowId", "version")
    VALUES (owner, 'RecurringOccurrence', OLD."id", OLD."version");
  RETURN OLD;
END;
$$ LANGUAGE plpgsql;
CREATE TRIGGER "RecurringOccurrence_sync_tombstone" AFTER DELETE ON "RecurringOccurrence" FOR EACH ROW EXECUTE FUNCTION finnit_sync_tombstone_recurringoccurrence();

-- RecurringEssentialProfile
ALTER TABLE "RecurringEssentialProfile" ADD COLUMN "version" INTEGER NOT NULL DEFAULT 1;
ALTER TABLE "RecurringEssentialProfile" ADD COLUMN "syncTxid" BIGINT NOT NULL DEFAULT 0;
ALTER TABLE "RecurringEssentialProfile" ALTER COLUMN "syncTxid" SET DEFAULT (pg_current_xact_id()::text::bigint);
ALTER TABLE "RecurringEssentialProfile" ADD COLUMN "clientUpdatedAt" TIMESTAMP(3);
CREATE INDEX "RecurringEssentialProfile_syncTxid_idx" ON "RecurringEssentialProfile" ("syncTxid");
CREATE TRIGGER "RecurringEssentialProfile_sync_bump" BEFORE UPDATE ON "RecurringEssentialProfile" FOR EACH ROW EXECUTE FUNCTION finnit_sync_bump();
CREATE OR REPLACE FUNCTION finnit_sync_tombstone_recurringessentialprofile() RETURNS trigger AS $$
DECLARE owner TEXT;
BEGIN
  owner := OLD."userId";
  INSERT INTO "SyncTombstone" ("userId", "entity", "rowId", "version")
    VALUES (owner, 'RecurringEssentialProfile', OLD."userId", OLD."version");
  RETURN OLD;
END;
$$ LANGUAGE plpgsql;
CREATE TRIGGER "RecurringEssentialProfile_sync_tombstone" AFTER DELETE ON "RecurringEssentialProfile" FOR EACH ROW EXECUTE FUNCTION finnit_sync_tombstone_recurringessentialprofile();

-- RecurringSuggestionState
ALTER TABLE "RecurringSuggestionState" ADD COLUMN "version" INTEGER NOT NULL DEFAULT 1;
ALTER TABLE "RecurringSuggestionState" ADD COLUMN "syncTxid" BIGINT NOT NULL DEFAULT 0;
ALTER TABLE "RecurringSuggestionState" ALTER COLUMN "syncTxid" SET DEFAULT (pg_current_xact_id()::text::bigint);
ALTER TABLE "RecurringSuggestionState" ADD COLUMN "clientUpdatedAt" TIMESTAMP(3);
CREATE INDEX "RecurringSuggestionState_syncTxid_idx" ON "RecurringSuggestionState" ("syncTxid");
CREATE TRIGGER "RecurringSuggestionState_sync_bump" BEFORE UPDATE ON "RecurringSuggestionState" FOR EACH ROW EXECUTE FUNCTION finnit_sync_bump();
CREATE OR REPLACE FUNCTION finnit_sync_tombstone_recurringsuggestionstate() RETURNS trigger AS $$
DECLARE owner TEXT;
BEGIN
  owner := OLD."userId";
  INSERT INTO "SyncTombstone" ("userId", "entity", "rowId", "version")
    VALUES (owner, 'RecurringSuggestionState', OLD."id", OLD."version");
  RETURN OLD;
END;
$$ LANGUAGE plpgsql;
CREATE TRIGGER "RecurringSuggestionState_sync_tombstone" AFTER DELETE ON "RecurringSuggestionState" FOR EACH ROW EXECUTE FUNCTION finnit_sync_tombstone_recurringsuggestionstate();

-- Budget
ALTER TABLE "Budget" ADD COLUMN "version" INTEGER NOT NULL DEFAULT 1;
ALTER TABLE "Budget" ADD COLUMN "syncTxid" BIGINT NOT NULL DEFAULT 0;
ALTER TABLE "Budget" ALTER COLUMN "syncTxid" SET DEFAULT (pg_current_xact_id()::text::bigint);
ALTER TABLE "Budget" ADD COLUMN "clientUpdatedAt" TIMESTAMP(3);
ALTER TABLE "Budget" ADD COLUMN IF NOT EXISTS "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;
CREATE INDEX "Budget_syncTxid_idx" ON "Budget" ("syncTxid");
CREATE TRIGGER "Budget_sync_bump" BEFORE UPDATE ON "Budget" FOR EACH ROW EXECUTE FUNCTION finnit_sync_bump();
CREATE OR REPLACE FUNCTION finnit_sync_tombstone_budget() RETURNS trigger AS $$
DECLARE owner TEXT;
BEGIN
  owner := OLD."userId";
  INSERT INTO "SyncTombstone" ("userId", "entity", "rowId", "version")
    VALUES (owner, 'Budget', OLD."id", OLD."version");
  RETURN OLD;
END;
$$ LANGUAGE plpgsql;
CREATE TRIGGER "Budget_sync_tombstone" AFTER DELETE ON "Budget" FOR EACH ROW EXECUTE FUNCTION finnit_sync_tombstone_budget();

-- BUDGET_CATEGORY
ALTER TABLE "BUDGET_CATEGORY" ADD COLUMN "version" INTEGER NOT NULL DEFAULT 1;
ALTER TABLE "BUDGET_CATEGORY" ADD COLUMN "syncTxid" BIGINT NOT NULL DEFAULT 0;
ALTER TABLE "BUDGET_CATEGORY" ALTER COLUMN "syncTxid" SET DEFAULT (pg_current_xact_id()::text::bigint);
ALTER TABLE "BUDGET_CATEGORY" ADD COLUMN "clientUpdatedAt" TIMESTAMP(3);
ALTER TABLE "BUDGET_CATEGORY" ADD COLUMN IF NOT EXISTS "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;
CREATE INDEX "BUDGET_CATEGORY_syncTxid_idx" ON "BUDGET_CATEGORY" ("syncTxid");
CREATE TRIGGER "BUDGET_CATEGORY_sync_bump" BEFORE UPDATE ON "BUDGET_CATEGORY" FOR EACH ROW EXECUTE FUNCTION finnit_sync_bump();
CREATE OR REPLACE FUNCTION finnit_sync_tombstone_budget_category() RETURNS trigger AS $$
DECLARE owner TEXT;
BEGIN
  owner := (SELECT p."userId" FROM "Budget" p WHERE p."id" = OLD."budgetId");
  -- The parent went first (a cascade): its own record covers this row.
  IF owner IS NULL THEN RETURN OLD; END IF;
  INSERT INTO "SyncTombstone" ("userId", "entity", "rowId", "version")
    VALUES (owner, 'BUDGET_CATEGORY', OLD."id", OLD."version");
  RETURN OLD;
END;
$$ LANGUAGE plpgsql;
CREATE TRIGGER "BUDGET_CATEGORY_sync_tombstone" AFTER DELETE ON "BUDGET_CATEGORY" FOR EACH ROW EXECUTE FUNCTION finnit_sync_tombstone_budget_category();

-- Goal
ALTER TABLE "Goal" ADD COLUMN "version" INTEGER NOT NULL DEFAULT 1;
ALTER TABLE "Goal" ADD COLUMN "syncTxid" BIGINT NOT NULL DEFAULT 0;
ALTER TABLE "Goal" ALTER COLUMN "syncTxid" SET DEFAULT (pg_current_xact_id()::text::bigint);
ALTER TABLE "Goal" ADD COLUMN "clientUpdatedAt" TIMESTAMP(3);
ALTER TABLE "Goal" ADD COLUMN IF NOT EXISTS "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;
CREATE INDEX "Goal_syncTxid_idx" ON "Goal" ("syncTxid");
CREATE TRIGGER "Goal_sync_bump" BEFORE UPDATE ON "Goal" FOR EACH ROW EXECUTE FUNCTION finnit_sync_bump();
CREATE OR REPLACE FUNCTION finnit_sync_tombstone_goal() RETURNS trigger AS $$
DECLARE owner TEXT;
BEGIN
  owner := OLD."userId";
  INSERT INTO "SyncTombstone" ("userId", "entity", "rowId", "version")
    VALUES (owner, 'Goal', OLD."id", OLD."version");
  RETURN OLD;
END;
$$ LANGUAGE plpgsql;
CREATE TRIGGER "Goal_sync_tombstone" AFTER DELETE ON "Goal" FOR EACH ROW EXECUTE FUNCTION finnit_sync_tombstone_goal();

-- GoalContribution
ALTER TABLE "GoalContribution" ADD COLUMN "version" INTEGER NOT NULL DEFAULT 1;
ALTER TABLE "GoalContribution" ADD COLUMN "syncTxid" BIGINT NOT NULL DEFAULT 0;
ALTER TABLE "GoalContribution" ALTER COLUMN "syncTxid" SET DEFAULT (pg_current_xact_id()::text::bigint);
ALTER TABLE "GoalContribution" ADD COLUMN "clientUpdatedAt" TIMESTAMP(3);
ALTER TABLE "GoalContribution" ADD COLUMN IF NOT EXISTS "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;
CREATE INDEX "GoalContribution_syncTxid_idx" ON "GoalContribution" ("syncTxid");
CREATE TRIGGER "GoalContribution_sync_bump" BEFORE UPDATE ON "GoalContribution" FOR EACH ROW EXECUTE FUNCTION finnit_sync_bump();
CREATE OR REPLACE FUNCTION finnit_sync_tombstone_goalcontribution() RETURNS trigger AS $$
DECLARE owner TEXT;
BEGIN
  owner := (SELECT p."userId" FROM "Goal" p WHERE p."id" = OLD."goalId");
  -- The parent went first (a cascade): its own record covers this row.
  IF owner IS NULL THEN RETURN OLD; END IF;
  INSERT INTO "SyncTombstone" ("userId", "entity", "rowId", "version")
    VALUES (owner, 'GoalContribution', OLD."id", OLD."version");
  RETURN OLD;
END;
$$ LANGUAGE plpgsql;
CREATE TRIGGER "GoalContribution_sync_tombstone" AFTER DELETE ON "GoalContribution" FOR EACH ROW EXECUTE FUNCTION finnit_sync_tombstone_goalcontribution();

-- Debt
ALTER TABLE "Debt" ADD COLUMN "version" INTEGER NOT NULL DEFAULT 1;
ALTER TABLE "Debt" ADD COLUMN "syncTxid" BIGINT NOT NULL DEFAULT 0;
ALTER TABLE "Debt" ALTER COLUMN "syncTxid" SET DEFAULT (pg_current_xact_id()::text::bigint);
ALTER TABLE "Debt" ADD COLUMN "clientUpdatedAt" TIMESTAMP(3);
CREATE INDEX "Debt_syncTxid_idx" ON "Debt" ("syncTxid");
CREATE TRIGGER "Debt_sync_bump" BEFORE UPDATE ON "Debt" FOR EACH ROW EXECUTE FUNCTION finnit_sync_bump();
CREATE OR REPLACE FUNCTION finnit_sync_tombstone_debt() RETURNS trigger AS $$
DECLARE owner TEXT;
BEGIN
  owner := OLD."userId";
  INSERT INTO "SyncTombstone" ("userId", "entity", "rowId", "version")
    VALUES (owner, 'Debt', OLD."id", OLD."version");
  RETURN OLD;
END;
$$ LANGUAGE plpgsql;
CREATE TRIGGER "Debt_sync_tombstone" AFTER DELETE ON "Debt" FOR EACH ROW EXECUTE FUNCTION finnit_sync_tombstone_debt();

-- Contact
ALTER TABLE "Contact" ADD COLUMN "version" INTEGER NOT NULL DEFAULT 1;
ALTER TABLE "Contact" ADD COLUMN "syncTxid" BIGINT NOT NULL DEFAULT 0;
ALTER TABLE "Contact" ALTER COLUMN "syncTxid" SET DEFAULT (pg_current_xact_id()::text::bigint);
ALTER TABLE "Contact" ADD COLUMN "clientUpdatedAt" TIMESTAMP(3);
CREATE INDEX "Contact_syncTxid_idx" ON "Contact" ("syncTxid");
CREATE TRIGGER "Contact_sync_bump" BEFORE UPDATE ON "Contact" FOR EACH ROW EXECUTE FUNCTION finnit_sync_bump();
CREATE OR REPLACE FUNCTION finnit_sync_tombstone_contact() RETURNS trigger AS $$
DECLARE owner TEXT;
BEGIN
  owner := OLD."userId";
  INSERT INTO "SyncTombstone" ("userId", "entity", "rowId", "version")
    VALUES (owner, 'Contact', OLD."id", OLD."version");
  RETURN OLD;
END;
$$ LANGUAGE plpgsql;
CREATE TRIGGER "Contact_sync_tombstone" AFTER DELETE ON "Contact" FOR EACH ROW EXECUTE FUNCTION finnit_sync_tombstone_contact();

-- DebtCharge
ALTER TABLE "DebtCharge" ADD COLUMN "version" INTEGER NOT NULL DEFAULT 1;
ALTER TABLE "DebtCharge" ADD COLUMN "syncTxid" BIGINT NOT NULL DEFAULT 0;
ALTER TABLE "DebtCharge" ALTER COLUMN "syncTxid" SET DEFAULT (pg_current_xact_id()::text::bigint);
ALTER TABLE "DebtCharge" ADD COLUMN "clientUpdatedAt" TIMESTAMP(3);
ALTER TABLE "DebtCharge" ADD COLUMN IF NOT EXISTS "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;
CREATE INDEX "DebtCharge_syncTxid_idx" ON "DebtCharge" ("syncTxid");
CREATE TRIGGER "DebtCharge_sync_bump" BEFORE UPDATE ON "DebtCharge" FOR EACH ROW EXECUTE FUNCTION finnit_sync_bump();
CREATE OR REPLACE FUNCTION finnit_sync_tombstone_debtcharge() RETURNS trigger AS $$
DECLARE owner TEXT;
BEGIN
  owner := (SELECT p."userId" FROM "Debt" p WHERE p."id" = OLD."debtId");
  -- The parent went first (a cascade): its own record covers this row.
  IF owner IS NULL THEN RETURN OLD; END IF;
  INSERT INTO "SyncTombstone" ("userId", "entity", "rowId", "version")
    VALUES (owner, 'DebtCharge', OLD."id", OLD."version");
  RETURN OLD;
END;
$$ LANGUAGE plpgsql;
CREATE TRIGGER "DebtCharge_sync_tombstone" AFTER DELETE ON "DebtCharge" FOR EACH ROW EXECUTE FUNCTION finnit_sync_tombstone_debtcharge();

-- DebtPayment
ALTER TABLE "DebtPayment" ADD COLUMN "version" INTEGER NOT NULL DEFAULT 1;
ALTER TABLE "DebtPayment" ADD COLUMN "syncTxid" BIGINT NOT NULL DEFAULT 0;
ALTER TABLE "DebtPayment" ALTER COLUMN "syncTxid" SET DEFAULT (pg_current_xact_id()::text::bigint);
ALTER TABLE "DebtPayment" ADD COLUMN "clientUpdatedAt" TIMESTAMP(3);
ALTER TABLE "DebtPayment" ADD COLUMN IF NOT EXISTS "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;
CREATE INDEX "DebtPayment_syncTxid_idx" ON "DebtPayment" ("syncTxid");
CREATE TRIGGER "DebtPayment_sync_bump" BEFORE UPDATE ON "DebtPayment" FOR EACH ROW EXECUTE FUNCTION finnit_sync_bump();
CREATE OR REPLACE FUNCTION finnit_sync_tombstone_debtpayment() RETURNS trigger AS $$
DECLARE owner TEXT;
BEGIN
  owner := (SELECT p."userId" FROM "Debt" p WHERE p."id" = OLD."debtId");
  -- The parent went first (a cascade): its own record covers this row.
  IF owner IS NULL THEN RETURN OLD; END IF;
  INSERT INTO "SyncTombstone" ("userId", "entity", "rowId", "version")
    VALUES (owner, 'DebtPayment', OLD."id", OLD."version");
  RETURN OLD;
END;
$$ LANGUAGE plpgsql;
CREATE TRIGGER "DebtPayment_sync_tombstone" AFTER DELETE ON "DebtPayment" FOR EACH ROW EXECUTE FUNCTION finnit_sync_tombstone_debtpayment();

-- DebtPaymentAllocation
ALTER TABLE "DebtPaymentAllocation" ADD COLUMN "version" INTEGER NOT NULL DEFAULT 1;
ALTER TABLE "DebtPaymentAllocation" ADD COLUMN "syncTxid" BIGINT NOT NULL DEFAULT 0;
ALTER TABLE "DebtPaymentAllocation" ALTER COLUMN "syncTxid" SET DEFAULT (pg_current_xact_id()::text::bigint);
ALTER TABLE "DebtPaymentAllocation" ADD COLUMN "clientUpdatedAt" TIMESTAMP(3);
ALTER TABLE "DebtPaymentAllocation" ADD COLUMN IF NOT EXISTS "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;
CREATE INDEX "DebtPaymentAllocation_syncTxid_idx" ON "DebtPaymentAllocation" ("syncTxid");
CREATE TRIGGER "DebtPaymentAllocation_sync_bump" BEFORE UPDATE ON "DebtPaymentAllocation" FOR EACH ROW EXECUTE FUNCTION finnit_sync_bump();
CREATE OR REPLACE FUNCTION finnit_sync_tombstone_debtpaymentallocation() RETURNS trigger AS $$
DECLARE owner TEXT;
BEGIN
  owner := (SELECT q."userId" FROM "DebtPayment" p JOIN "Debt" q ON q."id" = p."debtId" WHERE p."id" = OLD."paymentId");
  -- The parent went first (a cascade): its own record covers this row.
  IF owner IS NULL THEN RETURN OLD; END IF;
  INSERT INTO "SyncTombstone" ("userId", "entity", "rowId", "version")
    VALUES (owner, 'DebtPaymentAllocation', OLD."id", OLD."version");
  RETURN OLD;
END;
$$ LANGUAGE plpgsql;
CREATE TRIGGER "DebtPaymentAllocation_sync_tombstone" AFTER DELETE ON "DebtPaymentAllocation" FOR EACH ROW EXECUTE FUNCTION finnit_sync_tombstone_debtpaymentallocation();

-- Notification
ALTER TABLE "Notification" ADD COLUMN "version" INTEGER NOT NULL DEFAULT 1;
ALTER TABLE "Notification" ADD COLUMN "syncTxid" BIGINT NOT NULL DEFAULT 0;
ALTER TABLE "Notification" ALTER COLUMN "syncTxid" SET DEFAULT (pg_current_xact_id()::text::bigint);
ALTER TABLE "Notification" ADD COLUMN "clientUpdatedAt" TIMESTAMP(3);
ALTER TABLE "Notification" ADD COLUMN IF NOT EXISTS "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;
CREATE INDEX "Notification_syncTxid_idx" ON "Notification" ("syncTxid");
CREATE TRIGGER "Notification_sync_bump" BEFORE UPDATE ON "Notification" FOR EACH ROW EXECUTE FUNCTION finnit_sync_bump();
CREATE OR REPLACE FUNCTION finnit_sync_tombstone_notification() RETURNS trigger AS $$
DECLARE owner TEXT;
BEGIN
  owner := OLD."userId";
  INSERT INTO "SyncTombstone" ("userId", "entity", "rowId", "version")
    VALUES (owner, 'Notification', OLD."id", OLD."version");
  RETURN OLD;
END;
$$ LANGUAGE plpgsql;
CREATE TRIGGER "Notification_sync_tombstone" AFTER DELETE ON "Notification" FOR EACH ROW EXECUTE FUNCTION finnit_sync_tombstone_notification();

-- Tag
ALTER TABLE "Tag" ADD COLUMN "version" INTEGER NOT NULL DEFAULT 1;
ALTER TABLE "Tag" ADD COLUMN "syncTxid" BIGINT NOT NULL DEFAULT 0;
ALTER TABLE "Tag" ALTER COLUMN "syncTxid" SET DEFAULT (pg_current_xact_id()::text::bigint);
ALTER TABLE "Tag" ADD COLUMN "clientUpdatedAt" TIMESTAMP(3);
ALTER TABLE "Tag" ADD COLUMN IF NOT EXISTS "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;
CREATE INDEX "Tag_syncTxid_idx" ON "Tag" ("syncTxid");
CREATE TRIGGER "Tag_sync_bump" BEFORE UPDATE ON "Tag" FOR EACH ROW EXECUTE FUNCTION finnit_sync_bump();
CREATE OR REPLACE FUNCTION finnit_sync_tombstone_tag() RETURNS trigger AS $$
DECLARE owner TEXT;
BEGIN
  owner := OLD."userId";
  INSERT INTO "SyncTombstone" ("userId", "entity", "rowId", "version")
    VALUES (owner, 'Tag', OLD."id", OLD."version");
  RETURN OLD;
END;
$$ LANGUAGE plpgsql;
CREATE TRIGGER "Tag_sync_tombstone" AFTER DELETE ON "Tag" FOR EACH ROW EXECUTE FUNCTION finnit_sync_tombstone_tag();

-- TransactionTag
ALTER TABLE "TransactionTag" ADD COLUMN "version" INTEGER NOT NULL DEFAULT 1;
ALTER TABLE "TransactionTag" ADD COLUMN "syncTxid" BIGINT NOT NULL DEFAULT 0;
ALTER TABLE "TransactionTag" ALTER COLUMN "syncTxid" SET DEFAULT (pg_current_xact_id()::text::bigint);
ALTER TABLE "TransactionTag" ADD COLUMN "clientUpdatedAt" TIMESTAMP(3);
ALTER TABLE "TransactionTag" ADD COLUMN IF NOT EXISTS "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;
CREATE INDEX "TransactionTag_syncTxid_idx" ON "TransactionTag" ("syncTxid");
CREATE TRIGGER "TransactionTag_sync_bump" BEFORE UPDATE ON "TransactionTag" FOR EACH ROW EXECUTE FUNCTION finnit_sync_bump();
CREATE OR REPLACE FUNCTION finnit_sync_tombstone_transactiontag() RETURNS trigger AS $$
DECLARE owner TEXT;
BEGIN
  owner := (SELECT p."userId" FROM "Transaction" p WHERE p."id" = OLD."transactionId");
  -- The parent went first (a cascade): its own record covers this row.
  IF owner IS NULL THEN RETURN OLD; END IF;
  INSERT INTO "SyncTombstone" ("userId", "entity", "rowId", "version")
    VALUES (owner, 'TransactionTag', OLD."transactionId"||':'||OLD."tagId", OLD."version");
  RETURN OLD;
END;
$$ LANGUAGE plpgsql;
CREATE TRIGGER "TransactionTag_sync_tombstone" AFTER DELETE ON "TransactionTag" FOR EACH ROW EXECUTE FUNCTION finnit_sync_tombstone_transactiontag();

-- BankConnection
ALTER TABLE "BankConnection" ADD COLUMN "version" INTEGER NOT NULL DEFAULT 1;
ALTER TABLE "BankConnection" ADD COLUMN "syncTxid" BIGINT NOT NULL DEFAULT 0;
ALTER TABLE "BankConnection" ALTER COLUMN "syncTxid" SET DEFAULT (pg_current_xact_id()::text::bigint);
ALTER TABLE "BankConnection" ADD COLUMN "clientUpdatedAt" TIMESTAMP(3);
CREATE INDEX "BankConnection_syncTxid_idx" ON "BankConnection" ("syncTxid");
CREATE TRIGGER "BankConnection_sync_bump" BEFORE UPDATE ON "BankConnection" FOR EACH ROW EXECUTE FUNCTION finnit_sync_bump();
CREATE OR REPLACE FUNCTION finnit_sync_tombstone_bankconnection() RETURNS trigger AS $$
DECLARE owner TEXT;
BEGIN
  owner := OLD."userId";
  INSERT INTO "SyncTombstone" ("userId", "entity", "rowId", "version")
    VALUES (owner, 'BankConnection', OLD."id", OLD."version");
  RETURN OLD;
END;
$$ LANGUAGE plpgsql;
CREATE TRIGGER "BankConnection_sync_tombstone" AFTER DELETE ON "BankConnection" FOR EACH ROW EXECUTE FUNCTION finnit_sync_tombstone_bankconnection();

-- LinkedAccount
ALTER TABLE "LinkedAccount" ADD COLUMN "version" INTEGER NOT NULL DEFAULT 1;
ALTER TABLE "LinkedAccount" ADD COLUMN "syncTxid" BIGINT NOT NULL DEFAULT 0;
ALTER TABLE "LinkedAccount" ALTER COLUMN "syncTxid" SET DEFAULT (pg_current_xact_id()::text::bigint);
ALTER TABLE "LinkedAccount" ADD COLUMN "clientUpdatedAt" TIMESTAMP(3);
ALTER TABLE "LinkedAccount" ADD COLUMN IF NOT EXISTS "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;
CREATE INDEX "LinkedAccount_syncTxid_idx" ON "LinkedAccount" ("syncTxid");
CREATE TRIGGER "LinkedAccount_sync_bump" BEFORE UPDATE ON "LinkedAccount" FOR EACH ROW EXECUTE FUNCTION finnit_sync_bump();
CREATE OR REPLACE FUNCTION finnit_sync_tombstone_linkedaccount() RETURNS trigger AS $$
DECLARE owner TEXT;
BEGIN
  owner := (SELECT p."userId" FROM "BankConnection" p WHERE p."id" = OLD."bankConnectionId");
  -- The parent went first (a cascade): its own record covers this row.
  IF owner IS NULL THEN RETURN OLD; END IF;
  INSERT INTO "SyncTombstone" ("userId", "entity", "rowId", "version")
    VALUES (owner, 'LinkedAccount', OLD."id", OLD."version");
  RETURN OLD;
END;
$$ LANGUAGE plpgsql;
CREATE TRIGGER "LinkedAccount_sync_tombstone" AFTER DELETE ON "LinkedAccount" FOR EACH ROW EXECUTE FUNCTION finnit_sync_tombstone_linkedaccount();

-- StatementImport
ALTER TABLE "StatementImport" ADD COLUMN "version" INTEGER NOT NULL DEFAULT 1;
ALTER TABLE "StatementImport" ADD COLUMN "syncTxid" BIGINT NOT NULL DEFAULT 0;
ALTER TABLE "StatementImport" ALTER COLUMN "syncTxid" SET DEFAULT (pg_current_xact_id()::text::bigint);
ALTER TABLE "StatementImport" ADD COLUMN "clientUpdatedAt" TIMESTAMP(3);
CREATE INDEX "StatementImport_syncTxid_idx" ON "StatementImport" ("syncTxid");
CREATE TRIGGER "StatementImport_sync_bump" BEFORE UPDATE ON "StatementImport" FOR EACH ROW EXECUTE FUNCTION finnit_sync_bump();
CREATE OR REPLACE FUNCTION finnit_sync_tombstone_statementimport() RETURNS trigger AS $$
DECLARE owner TEXT;
BEGIN
  owner := OLD."userId";
  INSERT INTO "SyncTombstone" ("userId", "entity", "rowId", "version")
    VALUES (owner, 'StatementImport', OLD."id", OLD."version");
  RETURN OLD;
END;
$$ LANGUAGE plpgsql;
CREATE TRIGGER "StatementImport_sync_tombstone" AFTER DELETE ON "StatementImport" FOR EACH ROW EXECUTE FUNCTION finnit_sync_tombstone_statementimport();

-- ReceiptImport
ALTER TABLE "ReceiptImport" ADD COLUMN "version" INTEGER NOT NULL DEFAULT 1;
ALTER TABLE "ReceiptImport" ADD COLUMN "syncTxid" BIGINT NOT NULL DEFAULT 0;
ALTER TABLE "ReceiptImport" ALTER COLUMN "syncTxid" SET DEFAULT (pg_current_xact_id()::text::bigint);
ALTER TABLE "ReceiptImport" ADD COLUMN "clientUpdatedAt" TIMESTAMP(3);
CREATE INDEX "ReceiptImport_syncTxid_idx" ON "ReceiptImport" ("syncTxid");
CREATE TRIGGER "ReceiptImport_sync_bump" BEFORE UPDATE ON "ReceiptImport" FOR EACH ROW EXECUTE FUNCTION finnit_sync_bump();
CREATE OR REPLACE FUNCTION finnit_sync_tombstone_receiptimport() RETURNS trigger AS $$
DECLARE owner TEXT;
BEGIN
  owner := OLD."userId";
  INSERT INTO "SyncTombstone" ("userId", "entity", "rowId", "version")
    VALUES (owner, 'ReceiptImport', OLD."id", OLD."version");
  RETURN OLD;
END;
$$ LANGUAGE plpgsql;
CREATE TRIGGER "ReceiptImport_sync_tombstone" AFTER DELETE ON "ReceiptImport" FOR EACH ROW EXECUTE FUNCTION finnit_sync_tombstone_receiptimport();

-- ScreenshotImport
ALTER TABLE "ScreenshotImport" ADD COLUMN "version" INTEGER NOT NULL DEFAULT 1;
ALTER TABLE "ScreenshotImport" ADD COLUMN "syncTxid" BIGINT NOT NULL DEFAULT 0;
ALTER TABLE "ScreenshotImport" ALTER COLUMN "syncTxid" SET DEFAULT (pg_current_xact_id()::text::bigint);
ALTER TABLE "ScreenshotImport" ADD COLUMN "clientUpdatedAt" TIMESTAMP(3);
CREATE INDEX "ScreenshotImport_syncTxid_idx" ON "ScreenshotImport" ("syncTxid");
CREATE TRIGGER "ScreenshotImport_sync_bump" BEFORE UPDATE ON "ScreenshotImport" FOR EACH ROW EXECUTE FUNCTION finnit_sync_bump();
CREATE OR REPLACE FUNCTION finnit_sync_tombstone_screenshotimport() RETURNS trigger AS $$
DECLARE owner TEXT;
BEGIN
  owner := OLD."userId";
  INSERT INTO "SyncTombstone" ("userId", "entity", "rowId", "version")
    VALUES (owner, 'ScreenshotImport', OLD."id", OLD."version");
  RETURN OLD;
END;
$$ LANGUAGE plpgsql;
CREATE TRIGGER "ScreenshotImport_sync_tombstone" AFTER DELETE ON "ScreenshotImport" FOR EACH ROW EXECUTE FUNCTION finnit_sync_tombstone_screenshotimport();

COMMIT;
