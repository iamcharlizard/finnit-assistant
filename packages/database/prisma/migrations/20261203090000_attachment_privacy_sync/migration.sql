-- Offline sync: a movement's attachments are sent again when its privacy
-- can change (its own flag, or the automatic name it has): syncChanges
-- hides a private movement's file names, and devices only get a row again
-- when its syncTxid moves.
-- Rollback: ../../../scripts/rollbacks/20261203090000_attachment_privacy_sync.sql
BEGIN;

CREATE OR REPLACE FUNCTION finnit_sync_attachment_privacy() RETURNS trigger AS $$
BEGIN
  IF NEW."isPrivate" IS DISTINCT FROM OLD."isPrivate" OR NEW."aliasId" IS DISTINCT FROM OLD."aliasId" THEN
    UPDATE "Attachment"
    SET "syncTxid" = pg_current_xact_id()::text::bigint
    WHERE "transactionId" = NEW."id";
  END IF;
  RETURN NULL;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER "Transaction_sync_attachment_privacy"
  AFTER UPDATE OF "isPrivate", "aliasId" ON "Transaction"
  FOR EACH ROW EXECUTE FUNCTION finnit_sync_attachment_privacy();

COMMIT;
