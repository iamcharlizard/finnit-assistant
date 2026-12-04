-- Offline sync: which database a sync cursor belongs to. A copy of another
-- environment restored in place (pnpm db:refresh-testing, db:promote) gets a
-- new id, and a device whose cursor names another id downloads everything
-- again: transaction ids from one database mean nothing in another.
-- Every existing database gets its own random id.
-- Rollback: ../../../scripts/rollbacks/20261209090000_sync_database_id.sql
BEGIN;

ALTER TABLE "SyncRetention" ADD COLUMN "databaseId" UUID NOT NULL DEFAULT gen_random_uuid();
INSERT INTO "SyncRetention" ("id") VALUES (1) ON CONFLICT ("id") DO NOTHING;

COMMIT;
