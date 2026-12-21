-- Rollback of 20261221090000_savings_target.
-- Users' savings targets are dropped; the spending plan goes back to its
-- suggested rate for everyone.
-- Usage: psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f scripts/rollbacks/20261221090000_savings_target.sql
BEGIN;

ALTER TABLE "User" DROP CONSTRAINT IF EXISTS "User_savingsTargetPct_range";
ALTER TABLE "User" DROP COLUMN IF EXISTS "savingsTargetPct";

DELETE FROM "_prisma_migrations" WHERE "migration_name" = '20261221090000_savings_target';
COMMIT;
