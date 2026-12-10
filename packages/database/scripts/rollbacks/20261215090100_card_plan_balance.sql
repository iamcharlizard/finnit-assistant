-- Rollback of 20261215090100_card_plan_balance.
-- Standalone card plans go back to being counted as pending installments on
-- top of the card's debt. Adjustments recorded with "add" stay as movements.
-- Usage: psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f scripts/rollbacks/20261215090100_card_plan_balance.sql
BEGIN;

ALTER TABLE "Debt" DROP COLUMN IF EXISTS "cardBalanceFrom";

DELETE FROM "_prisma_migrations" WHERE "migration_name" = '20261215090100_card_plan_balance';
COMMIT;
