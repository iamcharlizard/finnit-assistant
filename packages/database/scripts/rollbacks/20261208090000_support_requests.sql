-- Rollback of 20261208090000_support_request_notification and
-- 20261208090100_support_requests (run it for both, newest first in one go).
-- Loses: the support requests (export them first if you need them:
--   \copy "SupportRequest" TO 'support.csv' CSV HEADER) and the admins'
--   "new support request" notifications, and the admins' User.pushSupport switch.
-- Postgres can't drop an enum value, so NotificationType is rebuilt without it.
-- Usage: psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f scripts/rollbacks/20261208090000_support_requests.sql
BEGIN;

DROP TABLE IF EXISTS "SupportRequest";
DROP TYPE IF EXISTS "SupportRequestStatus";
DROP TYPE IF EXISTS "SupportTopic";
ALTER TABLE "User" DROP COLUMN IF EXISTS "pushSupport";

DELETE FROM "Notification" WHERE "type" = 'support_request';

ALTER TYPE "NotificationType" RENAME TO "NotificationType_old";
CREATE TYPE "NotificationType" AS ENUM ('budget', 'debt_due', 'recurring', 'summary', 'balance_mismatch', 'uncategorized', 'card_statement', 'card_due', 'card_unpaid', 'movement_cancelled', 'bank_sync', 'import_ready');
ALTER TABLE "Notification" ALTER COLUMN "type" TYPE "NotificationType"
  USING "type"::text::"NotificationType";
DROP TYPE "NotificationType_old";

DELETE FROM "_prisma_migrations"
WHERE "migration_name" IN (
  '20261208090100_support_requests',
  '20261208090000_support_request_notification'
);
COMMIT;
