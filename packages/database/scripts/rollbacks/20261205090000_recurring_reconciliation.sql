-- Rollback of 20261205090000_recurring_reconciliation: doubtful matches
-- waiting for the user and expenses' original currency are lost (payments
-- already linked stay linked).
-- Usage: psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f scripts/rollbacks/20261205090000_recurring_reconciliation.sql
BEGIN;

DROP TABLE IF EXISTS "RecurringMatchSuggestion";
DROP FUNCTION IF EXISTS finnit_sync_tombstone_recurringmatchsuggestion();
DROP TYPE IF EXISTS "RecurringMatchStatus";
DELETE FROM "SyncTombstone" WHERE "entity" = 'RecurringMatchSuggestion';
ALTER TABLE "RecurringExpense" DROP COLUMN IF EXISTS "originalCurrency";
ALTER TABLE "RecurringExpense" DROP COLUMN IF EXISTS "originalAmount";

DELETE FROM "_prisma_migrations" WHERE "migration_name" = '20261205090000_recurring_reconciliation';
COMMIT;
