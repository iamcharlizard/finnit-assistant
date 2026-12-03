-- Rollback for migration 20261206090000_account_deletion_and_apple.
-- Loses: linked Apple accounts (those users sign in again with email or Google
-- and link Apple again) and pending account deletions (check first:
--   SELECT id, email, "deleteAfter" FROM "User" WHERE "deleteAfter" IS NOT NULL;
-- those users keep their accounts; their sessions were already closed).
-- Usage: psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f scripts/rollbacks/20261206090000_account_deletion_and_apple.sql

BEGIN;
DROP INDEX IF EXISTS "User_deleteAfter_idx";
DROP INDEX IF EXISTS "User_appleSubject_key";
ALTER TABLE "User" DROP COLUMN IF EXISTS "deleteAfter";
ALTER TABLE "User" DROP COLUMN IF EXISTS "deletionRequestedAt";
ALTER TABLE "User" DROP COLUMN IF EXISTS "appleSubject";
DELETE FROM "_prisma_migrations" WHERE "migration_name" = '20261206090000_account_deletion_and_apple';
COMMIT;
