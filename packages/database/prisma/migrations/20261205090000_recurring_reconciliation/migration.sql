-- Reconciling recurring payments with bank movements:
-- * RecurringExpense.originalAmount / originalCurrency: an expense charged in
--   another currency (15 USD on a card in MXN); `amount` stays the estimate
--   in the account's currency and the sync matches it more loosely.
-- * RecurringMatchSuggestion: a synced movement that may pay a scheduled
--   payment but not clearly enough to link it alone; the user confirms or
--   dismisses it. Synced to devices (owner: userId).
-- Rollback: ../../../scripts/rollbacks/20261205090000_recurring_reconciliation.sql
BEGIN;

ALTER TABLE "RecurringExpense" ADD COLUMN "originalAmount" DECIMAL(18,2);
ALTER TABLE "RecurringExpense" ADD COLUMN "originalCurrency" VARCHAR(3);

CREATE TYPE "RecurringMatchStatus" AS ENUM ('pending', 'accepted', 'dismissed');

CREATE TABLE "RecurringMatchSuggestion" (
  "id" TEXT NOT NULL,
  "userId" TEXT NOT NULL,
  "occurrenceId" TEXT NOT NULL,
  "transactionId" TEXT NOT NULL,
  "reason" VARCHAR(16) NOT NULL,
  "status" "RecurringMatchStatus" NOT NULL DEFAULT 'pending',
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  "version" INTEGER NOT NULL DEFAULT 1,
  "syncTxid" BIGINT NOT NULL DEFAULT (pg_current_xact_id()::text::bigint),
  "clientUpdatedAt" TIMESTAMP(3),
  CONSTRAINT "RecurringMatchSuggestion_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "RecurringMatchSuggestion_occurrenceId_transactionId_key" ON "RecurringMatchSuggestion" ("occurrenceId", "transactionId");
CREATE INDEX "RecurringMatchSuggestion_userId_status_idx" ON "RecurringMatchSuggestion" ("userId", "status");
CREATE INDEX "RecurringMatchSuggestion_transactionId_idx" ON "RecurringMatchSuggestion" ("transactionId");
CREATE INDEX "RecurringMatchSuggestion_userId_syncTxid_idx" ON "RecurringMatchSuggestion" ("userId", "syncTxid");

ALTER TABLE "RecurringMatchSuggestion" ADD CONSTRAINT "RecurringMatchSuggestion_userId_fkey"
  FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "RecurringMatchSuggestion" ADD CONSTRAINT "RecurringMatchSuggestion_occurrenceId_fkey"
  FOREIGN KEY ("occurrenceId") REFERENCES "RecurringOccurrence"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "RecurringMatchSuggestion" ADD CONSTRAINT "RecurringMatchSuggestion_transactionId_fkey"
  FOREIGN KEY ("transactionId") REFERENCES "Transaction"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TRIGGER "RecurringMatchSuggestion_sync_bump" BEFORE UPDATE ON "RecurringMatchSuggestion"
  FOR EACH ROW EXECUTE FUNCTION finnit_sync_bump();

CREATE OR REPLACE FUNCTION finnit_sync_tombstone_recurringmatchsuggestion() RETURNS trigger AS $$
BEGIN
  INSERT INTO "SyncTombstone" ("userId", "entity", "rowId", "version")
    VALUES (OLD."userId", 'RecurringMatchSuggestion', OLD."id", OLD."version");
  RETURN OLD;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER "RecurringMatchSuggestion_sync_tombstone" AFTER DELETE ON "RecurringMatchSuggestion"
  FOR EACH ROW EXECUTE FUNCTION finnit_sync_tombstone_recurringmatchsuggestion();

COMMIT;
