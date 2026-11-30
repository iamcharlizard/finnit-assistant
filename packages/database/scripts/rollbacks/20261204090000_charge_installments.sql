-- Rollback of 20261204090000_charge_installments: the purchases' schedules
-- go back to being worked out from their terms (edited dates and amounts
-- are lost).
-- Usage: psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f scripts/rollbacks/20261204090000_charge_installments.sql
BEGIN;

DROP TABLE IF EXISTS "DebtChargeInstallment";
DROP FUNCTION IF EXISTS finnit_sync_tombstone_debtchargeinstallment();
DELETE FROM "SyncTombstone" WHERE "entity" = 'DebtChargeInstallment';

DELETE FROM "_prisma_migrations" WHERE "migration_name" = '20261204090000_charge_installments';
COMMIT;
