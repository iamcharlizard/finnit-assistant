-- Rollback of 20261209090000_sync_database_id.
-- Loses: the database's sync id. Cursors handed out with it keep working
-- with the previous API (it ignores the id).
-- Usage: psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f scripts/rollbacks/20261209090000_sync_database_id.sql
BEGIN;

ALTER TABLE "SyncRetention" DROP COLUMN IF EXISTS "databaseId";
DELETE FROM _prisma_migrations WHERE migration_name = '20261209090000_sync_database_id';

COMMIT;
