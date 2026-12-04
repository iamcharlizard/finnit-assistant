-- Turns a fresh copy of production (restored next to testing's database, not
-- swapped in yet) into something safe for testing. Run by
-- db-refresh-testing.sh in the copy, as a superuser (the container's
-- POSTGRES_USER), followed by new-database-id.sql, both inside one
-- BEGIN … COMMIT the script adds (sanitize_sql in remote-db.sh).
--
-- Must run in testing's Postgres (the cluster whose transaction ids the
-- testing API hands out in sync cursors), after the restore.

-- 1. Testing never pushes to real phones: the phones register again with
--    testing's API (Finnit Dev / Beta) when they open it.
DELETE FROM "PushDevice";

-- 2. No bank syncs or new connections. Testing uses Syncfy's production key
--    (docs/operations/deployment.md), and the copy has production's
--    credentials: a sync would log in to the real banks a second time.
INSERT INTO "GlobalSettings" ("id", "bankSyncEnabled", "updatedAt")
VALUES (1, false, now())
ON CONFLICT ("id") DO UPDATE SET "bankSyncEnabled" = false, "updatedAt" = now();

-- 3. Testing's API must never delete a real Syncfy user: purging an account
--    (account deletion) deletes the Syncfy users it finds here, and with
--    the production key they are production's. Without these rows it knows
--    none. (BankConnection rows stay, so the accounts still show their bank.)
DELETE FROM "BankProviderUser";

-- From here on, no triggers: the offline-sync triggers would bump versions
-- and stamp new transaction ids on every row touched.
SET LOCAL session_replication_role = replica;

-- 4. Every open session ends (testing's sessions of these same user ids).
UPDATE "User" SET "tokenVersion" = "tokenVersion" + 1;

-- 5. Offline sync. Rows carry production's transaction ids (syncTxid), which
--    mean nothing in testing's cluster: some may be above testing's current
--    ids, and a full download (lo = 0, hi = the oldest running transaction
--    when it starts) would skip them until testing's counter caught up.
--    Every row and deletion goes to 0: inside the first window of any full
--    download (0 <= syncTxid < hi), and below every incremental cursor, so
--    each row is sent exactly once to each device, in its full download.
--    Rows changed later get testing's real ids as usual.
DO $$
DECLARE
  t text;
BEGIN
  FOR t IN
    SELECT c.table_name
    FROM information_schema.columns c
    JOIN information_schema.tables tb
      ON tb.table_schema = c.table_schema AND tb.table_name = c.table_name
    WHERE c.table_schema = current_schema()
      AND c.column_name = 'syncTxid'
      AND tb.table_type = 'BASE TABLE'
  LOOP
    EXECUTE format('UPDATE %I SET "syncTxid" = 0 WHERE "syncTxid" <> 0', t);
  END LOOP;
END $$;

-- 6. Devices holding a cursor of testing's previous database start over:
--    the floor goes to the oldest transaction running now. Every cursor
--    testing handed out is at or below it (a cursor's lo is the oldest
--    running transaction when its window opened, which never goes down),
--    and `lo <= floor` answers reset even to cursors without a database id
--    or an API that doesn't check it. New windows start at or above it.
INSERT INTO "SyncRetention" ("id") VALUES (1) ON CONFLICT ("id") DO NOTHING;
UPDATE "SyncRetention"
SET "tombstoneFloor" = pg_snapshot_xmin(pg_current_snapshot())::text::bigint,
    "updatedAt" = now()
WHERE "id" = 1;

-- 7. And a database id of its own (cursors with an id reset on it alone):
--    new-database-id.sql, which the script sends right after this file.
