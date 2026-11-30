-- A file the app uploaded from its offline queue (receipt, bank app
-- screenshot, statement) was read: ready to review, or it couldn't be read
-- (import_ready; relatedEntityType receipt | screenshot | statement).
-- No rows use the new value here (it can't be used in the same
-- transaction that adds it).
-- Rollback: ../../../scripts/rollbacks/20261201090000_import_ready_notification.sql
BEGIN;

ALTER TYPE "NotificationType" ADD VALUE IF NOT EXISTS 'import_ready';

COMMIT;
