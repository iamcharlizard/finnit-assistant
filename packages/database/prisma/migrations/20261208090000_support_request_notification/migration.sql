-- Admins get an in-app notification when someone sends the public support
-- form (support_request). No rows use the new value here (it can't be used
-- in the same transaction that adds it); the table comes in the next
-- migration.
-- Rollback: ../../../scripts/rollbacks/20261208090000_support_requests.sql
BEGIN;

ALTER TYPE "NotificationType" ADD VALUE IF NOT EXISTS 'support_request';

COMMIT;
