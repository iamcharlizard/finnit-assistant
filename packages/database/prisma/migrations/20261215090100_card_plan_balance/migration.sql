-- Card purchases in installments (card_installments) without a linked
-- purchase on a manual card: the day the whole remaining purchase was put
-- in the card's balance. From then the card bills the plan month by month,
-- as it does for a linked purchase, so the installments are not counted
-- twice (once in the card's debt, again as pending installments).
-- Rollback: ../../../scripts/rollbacks/20261215090100_card_plan_balance.sql
BEGIN;

ALTER TABLE "Debt" ADD COLUMN "cardBalanceFrom" DATE;

COMMIT;
