-- Personal loans: every debt (charge) has a deadline, none, or installments
-- on the lender card's payment day; one movement pays everything owed to a
-- person (one DebtPayment per loan); payments go to charge installments.
--
-- - DebtCharge.paymentDay: the lender card's payment day (at months).
-- - DebtChargeInstallment.dueDate nullable (an amount without deadline) and
--   paidAmount (what payments put on it).
-- - DebtPaymentAllocation.installmentId (next to occurrenceId; exactly one).
-- - DebtPayment: unique (transactionId, debtId) instead of (transactionId).
-- - Backfill for personal loans without an agreed payment (scheduled by
--   their charges): one undated installment for every charge without
--   installments; installments paid before registering a charge are paid;
--   what split payments put on scheduled payments moves to the installments
--   of that date; every payment's money not on an installment is applied
--   oldest first (dated by date, undated last), so what is left on the
--   installments adds up to the loan's balance; scheduled payments take
--   their installments' paid amount and status.
-- Rollback: ../../../scripts/rollbacks/20261212090000_personal_loan_deadlines_and_lender_payments.sql
BEGIN;

ALTER TABLE "DebtCharge" ADD COLUMN "paymentDay" SMALLINT;
ALTER TABLE "DebtCharge" ADD CONSTRAINT "DebtCharge_paymentDay_check"
  CHECK ("paymentDay" IS NULL OR "paymentDay" BETWEEN 1 AND 31);

ALTER TABLE "DebtChargeInstallment"
  ADD COLUMN "paidAmount" DECIMAL(18,2) NOT NULL DEFAULT 0,
  ALTER COLUMN "dueDate" DROP NOT NULL;

ALTER TABLE "DebtPaymentAllocation"
  ADD COLUMN "installmentId" TEXT,
  ALTER COLUMN "occurrenceId" DROP NOT NULL;
CREATE INDEX "DebtPaymentAllocation_installmentId_idx" ON "DebtPaymentAllocation"("installmentId");
CREATE UNIQUE INDEX "DebtPaymentAllocation_paymentId_installmentId_key" ON "DebtPaymentAllocation"("paymentId", "installmentId");
ALTER TABLE "DebtPaymentAllocation" ADD CONSTRAINT "DebtPaymentAllocation_installmentId_fkey"
  FOREIGN KEY ("installmentId") REFERENCES "DebtChargeInstallment"("id") ON DELETE CASCADE ON UPDATE CASCADE;

DROP INDEX "DebtPayment_transactionId_key";
CREATE UNIQUE INDEX "DebtPayment_transactionId_debtId_key" ON "DebtPayment"("transactionId", "debtId");

-- ── Backfill ────────────────────────────────────────────────────────────
DO $$
DECLARE
  loan RECORD;
  alloc RECORD;
  pay RECORD;
  item RECORD;
  left_amount NUMERIC;
  part NUMERIC;
  preferred DATE;
BEGIN
  FOR loan IN
    SELECT d."id" FROM "Debt" d
    WHERE d."loanType" = 'personal' AND d."installmentAmount" IS NULL
  LOOP
    -- An amount without installments: one installment without deadline.
    INSERT INTO "DebtChargeInstallment" ("id", "chargeId", "number", "dueDate", "amount", "updatedAt")
    SELECT c."id" || '#1', c."id", 1, NULL, c."totalToRepay", CURRENT_TIMESTAMP
    FROM "DebtCharge" c
    WHERE c."debtId" = loan."id" AND c."installments" IS NULL
      AND NOT EXISTS (SELECT 1 FROM "DebtChargeInstallment" i WHERE i."chargeId" = c."id");

    -- Paid before the charge was registered (its historical payments).
    UPDATE "DebtChargeInstallment" i SET "paidAmount" = i."amount"
    FROM "DebtCharge" c
    WHERE c."id" = i."chargeId" AND c."debtId" = loan."id" AND i."number" <= c."installmentsPaid";

    -- Split payments on scheduled payments go to that date's installments.
    FOR alloc IN
      SELECT a."id", a."paymentId", a."amount", COALESCE(o."originalDueDate", o."dueDate") AS day
      FROM "DebtPaymentAllocation" a
      JOIN "RecurringOccurrence" o ON o."id" = a."occurrenceId"
      JOIN "RecurringExpense" e ON e."id" = o."recurringExpenseId"
      WHERE e."debtId" = loan."id"
      ORDER BY a."createdAt"
    LOOP
      left_amount := alloc."amount";
      FOR item IN
        SELECT i."id", i."amount" - i."paidAmount" AS due
        FROM "DebtChargeInstallment" i JOIN "DebtCharge" c ON c."id" = i."chargeId"
        WHERE c."debtId" = loan."id" AND i."dueDate" = alloc.day AND i."paidAmount" < i."amount"
        ORDER BY c."date", c."createdAt", i."number"
      LOOP
        EXIT WHEN left_amount <= 0;
        part := LEAST(left_amount, item.due);
        INSERT INTO "DebtPaymentAllocation" ("id", "paymentId", "installmentId", "amount", "updatedAt")
        VALUES (gen_random_uuid()::text, alloc."paymentId", item."id", part, CURRENT_TIMESTAMP)
        ON CONFLICT ("paymentId", "installmentId")
          DO UPDATE SET "amount" = "DebtPaymentAllocation"."amount" + EXCLUDED."amount";
        UPDATE "DebtChargeInstallment" SET "paidAmount" = "paidAmount" + part WHERE "id" = item."id";
        left_amount := left_amount - part;
      END LOOP;
      -- What didn't fit is applied with the rest of that payment below.
      DELETE FROM "DebtPaymentAllocation" WHERE "id" = alloc."id";
    END LOOP;

    -- Money of every payment not on an installment yet, oldest first.
    FOR pay IN
      SELECT p."id", p."amount" - COALESCE((SELECT SUM(a."amount") FROM "DebtPaymentAllocation" a WHERE a."paymentId" = p."id"), 0) AS floating,
        (SELECT COALESCE(o."originalDueDate", o."dueDate")
           FROM "RecurringOccurrence" o JOIN "RecurringExpense" e ON e."id" = o."recurringExpenseId"
          WHERE e."debtId" = loan."id" AND p."transactionId" IS NOT NULL AND o."transactionId" = p."transactionId"
          LIMIT 1) AS day
      FROM "DebtPayment" p
      WHERE p."debtId" = loan."id" AND p."chargeId" IS NULL
      ORDER BY p."date", p."id"
    LOOP
      left_amount := pay.floating;
      preferred := pay.day;
      CONTINUE WHEN left_amount <= 0;
      FOR item IN
        SELECT i."id", i."amount" - i."paidAmount" AS due
        FROM "DebtChargeInstallment" i JOIN "DebtCharge" c ON c."id" = i."chargeId"
        WHERE c."debtId" = loan."id" AND i."paidAmount" < i."amount"
        ORDER BY (preferred IS NOT NULL AND i."dueDate" = preferred) DESC,
          i."dueDate" ASC NULLS LAST, c."date", c."createdAt", i."number"
      LOOP
        EXIT WHEN left_amount <= 0;
        part := LEAST(left_amount, item.due);
        INSERT INTO "DebtPaymentAllocation" ("id", "paymentId", "installmentId", "amount", "updatedAt")
        VALUES (gen_random_uuid()::text, pay."id", item."id", part, CURRENT_TIMESTAMP)
        ON CONFLICT ("paymentId", "installmentId")
          DO UPDATE SET "amount" = "DebtPaymentAllocation"."amount" + EXCLUDED."amount";
        UPDATE "DebtChargeInstallment" SET "paidAmount" = "paidAmount" + part WHERE "id" = item."id";
        left_amount := left_amount - part;
      END LOOP;
    END LOOP;

    -- Scheduled payments follow their installments.
    UPDATE "RecurringOccurrence" o
    SET "paidAmount" = LEAST(s.paid, o."expectedAmount"),
        "status" = CASE WHEN s.paid >= o."expectedAmount" AND o."expectedAmount" > 0
                        THEN 'paid'::"OccurrenceStatus" ELSE o."status" END,
        "paidAt" = CASE WHEN s.paid >= o."expectedAmount" AND o."expectedAmount" > 0
                        THEN COALESCE(o."paidAt", CURRENT_TIMESTAMP) ELSE o."paidAt" END,
        "matchedBy" = CASE WHEN s.paid >= o."expectedAmount" AND o."expectedAmount" > 0
                        THEN COALESCE(o."matchedBy", 'manual'::"OccurrenceMatchSource") ELSE o."matchedBy" END
    FROM (
      SELECT i."dueDate" AS day, SUM(i."paidAmount") AS paid
      FROM "DebtChargeInstallment" i JOIN "DebtCharge" c ON c."id" = i."chargeId"
      WHERE c."debtId" = loan."id" AND i."dueDate" IS NOT NULL
        -- Paid before registering: not a payment of the scheduled one.
        AND i."number" > c."installmentsPaid"
      GROUP BY i."dueDate"
    ) s, "RecurringExpense" e
    WHERE e."debtId" = loan."id" AND o."recurringExpenseId" = e."id"
      AND COALESCE(o."originalDueDate", o."dueDate") = s.day
      AND o."status" IN ('upcoming', 'missed');
  END LOOP;
END $$;

ALTER TABLE "DebtPaymentAllocation" ADD CONSTRAINT "DebtPaymentAllocation_target_check"
  CHECK ((("occurrenceId" IS NOT NULL)::int + ("installmentId" IS NOT NULL)::int) = 1);

COMMIT;
