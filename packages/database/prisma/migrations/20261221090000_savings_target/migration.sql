-- The share of income (%) the user wants to save each month: the advisor's
-- spending plan and Ajustes use it; null = the plan suggests one from the
-- user's habits. Not synced to devices (the plan is online only).
-- Rollback: ../../../scripts/rollbacks/20261221090000_savings_target.sql
BEGIN;

ALTER TABLE "User" ADD COLUMN "savingsTargetPct" SMALLINT;
ALTER TABLE "User" ADD CONSTRAINT "User_savingsTargetPct_range"
  CHECK ("savingsTargetPct" IS NULL OR "savingsTargetPct" BETWEEN 1 AND 80);

COMMIT;
