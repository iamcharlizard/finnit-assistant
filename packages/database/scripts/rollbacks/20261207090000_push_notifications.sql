-- Rollback for migration 20261207090000_push_notifications.
-- Loses: registered phones (they register again on the next app start once
-- push is back), users' push group choices and the push delivery log.
-- Usage: psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f scripts/rollbacks/20261207090000_push_notifications.sql

BEGIN;
DROP TABLE IF EXISTS "PushDelivery";
DROP TABLE IF EXISTS "PushDevice";
DROP TYPE IF EXISTS "PushDeliveryStatus";
ALTER TABLE "User" DROP COLUMN IF EXISTS "pushMovements";
ALTER TABLE "User" DROP COLUMN IF EXISTS "pushBanks";
ALTER TABLE "User" DROP COLUMN IF EXISTS "pushPayments";
ALTER TABLE "User" DROP COLUMN IF EXISTS "pushCards";
DELETE FROM "_prisma_migrations" WHERE "migration_name" = '20261207090000_push_notifications';
COMMIT;
