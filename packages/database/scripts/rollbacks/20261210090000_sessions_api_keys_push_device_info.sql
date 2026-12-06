-- Rollback for migration 20261210090000_sessions_api_keys_push_device_info.
-- Loses: sign-in sessions (tokens issued with a session id keep working only
-- if the API that reads them is rolled back too: the old API ignores `sid`),
-- every developer API key, and push devices' names/models/versions.
-- Usage: psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f scripts/rollbacks/20261210090000_sessions_api_keys_push_device_info.sql

BEGIN;
ALTER TABLE "PushDevice" DROP CONSTRAINT IF EXISTS "PushDevice_sessionId_fkey";
DROP INDEX IF EXISTS "PushDevice_sessionId_idx";
ALTER TABLE "PushDevice" DROP COLUMN IF EXISTS "sessionId";
ALTER TABLE "PushDevice" DROP COLUMN IF EXISTS "appVersion";
ALTER TABLE "PushDevice" DROP COLUMN IF EXISTS "osVersion";
ALTER TABLE "PushDevice" DROP COLUMN IF EXISTS "model";
ALTER TABLE "PushDevice" DROP COLUMN IF EXISTS "deviceName";
DROP TABLE IF EXISTS "ApiKey";
DROP TABLE IF EXISTS "UserSession";
DELETE FROM "_prisma_migrations" WHERE "migration_name" = '20261210090000_sessions_api_keys_push_device_info';
COMMIT;
