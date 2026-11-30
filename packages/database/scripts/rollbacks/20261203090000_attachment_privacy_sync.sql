-- Rollback of 20261203090000_attachment_privacy_sync.
-- Usage: psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f scripts/rollbacks/20261203090000_attachment_privacy_sync.sql
BEGIN;

DROP TRIGGER IF EXISTS "Transaction_sync_attachment_privacy" ON "Transaction";
DROP FUNCTION IF EXISTS finnit_sync_attachment_privacy();

DELETE FROM "_prisma_migrations" WHERE "migration_name" = '20261203090000_attachment_privacy_sync';
COMMIT;
