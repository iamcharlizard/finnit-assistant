-- Gives a restored copy its own sync database id (SyncRetention.databaseId),
-- so devices holding a cursor of the database it replaces download
-- everything again. Changes nothing else. A copy whose schema predates the
-- column gets a fresh id when its API applies 20261209090000_sync_database_id.
-- Used by db-promote.sh and db-refresh-testing.sh (via refresh-testing-sanitize.sql).
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = current_schema()
      AND table_name = 'SyncRetention' AND column_name = 'databaseId'
  ) THEN
    INSERT INTO "SyncRetention" ("id") VALUES (1) ON CONFLICT ("id") DO NOTHING;
    UPDATE "SyncRetention" SET "databaseId" = gen_random_uuid() WHERE "id" = 1;
  END IF;
END $$;
