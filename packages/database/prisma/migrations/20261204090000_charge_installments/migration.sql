-- Each installment of a financed purchase (or a personal loan's amount)
-- stored on its own: its due date and amount, so the user can change one.
-- The API fills the table for existing purchases when it starts
-- (ChargeInstallmentBackfill, same rule as before); until then the schedule
-- is still worked out from the purchase's terms. Synced to devices like the
-- other child tables (owner through the charge's debt).
-- Rollback: ../../../scripts/rollbacks/20261204090000_charge_installments.sql
BEGIN;

CREATE TABLE "DebtChargeInstallment" (
  "id" TEXT NOT NULL,
  "chargeId" TEXT NOT NULL,
  "number" SMALLINT NOT NULL,
  "dueDate" DATE NOT NULL,
  "amount" DECIMAL(18,2) NOT NULL,
  "editedAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "version" INTEGER NOT NULL DEFAULT 1,
  "syncTxid" BIGINT NOT NULL DEFAULT (pg_current_xact_id()::text::bigint),
  "clientUpdatedAt" TIMESTAMP(3),
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "DebtChargeInstallment_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "DebtChargeInstallment_chargeId_number_key" ON "DebtChargeInstallment" ("chargeId", "number");
CREATE INDEX "DebtChargeInstallment_syncTxid_idx" ON "DebtChargeInstallment" ("syncTxid");

ALTER TABLE "DebtChargeInstallment" ADD CONSTRAINT "DebtChargeInstallment_chargeId_fkey"
  FOREIGN KEY ("chargeId") REFERENCES "DebtCharge"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TRIGGER "DebtChargeInstallment_sync_bump" BEFORE UPDATE ON "DebtChargeInstallment"
  FOR EACH ROW EXECUTE FUNCTION finnit_sync_bump();

CREATE OR REPLACE FUNCTION finnit_sync_tombstone_debtchargeinstallment() RETURNS trigger AS $$
DECLARE owner TEXT;
BEGIN
  owner := (SELECT q."userId" FROM "DebtCharge" c JOIN "Debt" q ON q."id" = c."debtId" WHERE c."id" = OLD."chargeId");
  -- The parent went first (a cascade): its own record covers this row.
  IF owner IS NULL THEN RETURN OLD; END IF;
  INSERT INTO "SyncTombstone" ("userId", "entity", "rowId", "version")
    VALUES (owner, 'DebtChargeInstallment', OLD."id", OLD."version");
  RETURN OLD;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER "DebtChargeInstallment_sync_tombstone" AFTER DELETE ON "DebtChargeInstallment"
  FOR EACH ROW EXECUTE FUNCTION finnit_sync_tombstone_debtchargeinstallment();

COMMIT;
