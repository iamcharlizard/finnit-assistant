-- Account deletion from the app (Apple guideline 5.1.1(v)) and Sign in with Apple.
-- User.deletionRequestedAt / deleteAfter: the user asked to delete the account;
-- the purge job erases it after deleteAfter, signing in before then cancels it.
-- User.appleSubject: the Apple account ("sub") linked to the user.
-- Rollback: ../../../scripts/rollbacks/20261206090000_account_deletion_and_apple.sql
BEGIN;

ALTER TABLE "User" ADD COLUMN "appleSubject" TEXT;
ALTER TABLE "User" ADD COLUMN "deletionRequestedAt" TIMESTAMP(3);
ALTER TABLE "User" ADD COLUMN "deleteAfter" TIMESTAMP(3);

CREATE UNIQUE INDEX "User_appleSubject_key" ON "User"("appleSubject");
CREATE INDEX "User_deleteAfter_idx" ON "User"("deleteAfter");

COMMIT;
