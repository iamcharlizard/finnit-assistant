-- Card purchases in installments (card_installments): the bank's credit
-- that reverses the whole purchase when it moves to installments (paso a
-- meses) is linked to its plan, so it never counts as a card payment and
-- the card bills the plan month by month from that day.
--
-- - Debt.reversalTransactionId: that credit (one plan per movement); the
--   link goes away if the movement is deleted.
-- Rollback: ../../../scripts/rollbacks/20261213090000_card_installments_reversal.sql
BEGIN;

ALTER TABLE "Debt" ADD COLUMN "reversalTransactionId" TEXT;

CREATE UNIQUE INDEX "Debt_reversalTransactionId_key" ON "Debt"("reversalTransactionId");

ALTER TABLE "Debt" ADD CONSTRAINT "Debt_reversalTransactionId_fkey" FOREIGN KEY ("reversalTransactionId") REFERENCES "Transaction"("id") ON DELETE SET NULL ON UPDATE CASCADE;

COMMIT;
