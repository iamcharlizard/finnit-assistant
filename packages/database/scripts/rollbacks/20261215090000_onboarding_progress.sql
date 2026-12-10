-- Rollback of 20261215090000_onboarding_progress.
-- Users lose their onboarding progress: the app shows the checklist and the
-- welcome slides again (the device's own flag still hides the slides).
-- Usage: psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f scripts/rollbacks/20261215090000_onboarding_progress.sql
BEGIN;

ALTER TABLE "User" DROP COLUMN IF EXISTS "onboardingGuidesSeen";
ALTER TABLE "User" DROP COLUMN IF EXISTS "onboardingGuidesSkipped";
ALTER TABLE "User" DROP COLUMN IF EXISTS "onboardingChecklistHiddenAt";
ALTER TABLE "User" DROP COLUMN IF EXISTS "onboardingWelcomeSeenAt";

DELETE FROM "_prisma_migrations" WHERE "migration_name" = '20261215090000_onboarding_progress';
COMMIT;
