-- Onboarding progress per user ("Configura tu cuenta" on the app's Inicio).
--
-- - User.onboardingGuidesSeen / onboardingGuidesSkipped: keys of the guides
--   the user opened or skipped ("No tengo deudas").
-- - User.onboardingChecklistHiddenAt: they hid the checklist.
-- - User.onboardingWelcomeSeenAt: they saw the welcome slides; existing
--   users are marked as having seen them when they joined.
-- Rollback: ../../../scripts/rollbacks/20261215090000_onboarding_progress.sql
BEGIN;

ALTER TABLE "User" ADD COLUMN "onboardingGuidesSeen" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[];
ALTER TABLE "User" ADD COLUMN "onboardingGuidesSkipped" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[];
ALTER TABLE "User" ADD COLUMN "onboardingChecklistHiddenAt" TIMESTAMP(3);
ALTER TABLE "User" ADD COLUMN "onboardingWelcomeSeenAt" TIMESTAMP(3);

UPDATE "User" SET "onboardingWelcomeSeenAt" = "createdAt";

COMMIT;
