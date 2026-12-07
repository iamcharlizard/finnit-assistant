-- Rollback of 20261213090000_card_installments_reversal.
-- Plans forget the bank's credit that reversed their purchase: that credit
-- counts as a card payment again and the movements stay as they are.
-- Usage: psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f scripts/rollbacks/20261213090000_card_installments_reversal.sql
BEGIN;

ALTER TABLE "Debt" DROP CONSTRAINT IF EXISTS "Debt_reversalTransactionId_fkey";
DROP INDEX IF EXISTS "Debt_reversalTransactionId_key";
ALTER TABLE "Debt" DROP COLUMN IF EXISTS "reversalTransactionId";

DELETE FROM "_prisma_migrations" WHERE "migration_name" = '20261213090000_card_installments_reversal';
COMMIT;
