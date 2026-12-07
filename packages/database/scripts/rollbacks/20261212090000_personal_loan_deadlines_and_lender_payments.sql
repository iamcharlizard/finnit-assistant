-- Rollback of 20261212090000_personal_loan_deadlines_and_lender_payments.
-- Payments stay (balances don't change); what they put on installments is
-- forgotten (they become free payments, abonos), installments without a
-- deadline go, and so do the card payment days (installments already built
-- on them keep their dates). Refuses to run while a movement pays more
-- than one loan (one DebtPayment per movement again): delete or split
-- those payments first.
-- Usage: psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f scripts/rollbacks/20261212090000_personal_loan_deadlines_and_lender_payments.sql
BEGIN;

DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM "DebtPayment" WHERE "transactionId" IS NOT NULL
    GROUP BY "transactionId" HAVING COUNT(*) > 1
  ) THEN
    RAISE EXCEPTION 'A movement pays several loans: delete or split those payments before rolling back';
  END IF;
END $$;

ALTER TABLE "DebtPaymentAllocation" DROP CONSTRAINT IF EXISTS "DebtPaymentAllocation_target_check";
DELETE FROM "DebtPaymentAllocation" WHERE "installmentId" IS NOT NULL;
ALTER TABLE "DebtPaymentAllocation" DROP CONSTRAINT IF EXISTS "DebtPaymentAllocation_installmentId_fkey";
DROP INDEX IF EXISTS "DebtPaymentAllocation_paymentId_installmentId_key";
DROP INDEX IF EXISTS "DebtPaymentAllocation_installmentId_idx";
ALTER TABLE "DebtPaymentAllocation" DROP COLUMN "installmentId",
  ALTER COLUMN "occurrenceId" SET NOT NULL;

DELETE FROM "DebtChargeInstallment" WHERE "dueDate" IS NULL;
ALTER TABLE "DebtChargeInstallment" DROP COLUMN "paidAmount",
  ALTER COLUMN "dueDate" SET NOT NULL;

ALTER TABLE "DebtCharge" DROP CONSTRAINT IF EXISTS "DebtCharge_paymentDay_check";
ALTER TABLE "DebtCharge" DROP COLUMN "paymentDay";

DROP INDEX IF EXISTS "DebtPayment_transactionId_debtId_key";
CREATE UNIQUE INDEX "DebtPayment_transactionId_key" ON "DebtPayment"("transactionId");

DELETE FROM "_prisma_migrations" WHERE "migration_name" = '20261212090000_personal_loan_deadlines_and_lender_payments';
COMMIT;
