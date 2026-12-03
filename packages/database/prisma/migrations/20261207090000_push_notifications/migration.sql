-- Push notifications (Expo push service): the phones that receive them,
-- each user's push groups, and which notifications already went out.
-- Rollback: ../../../scripts/rollbacks/20261207090000_push_notifications.sql
BEGIN;

ALTER TABLE "User" ADD COLUMN "pushCards" BOOLEAN NOT NULL DEFAULT true;
ALTER TABLE "User" ADD COLUMN "pushPayments" BOOLEAN NOT NULL DEFAULT true;
ALTER TABLE "User" ADD COLUMN "pushBanks" BOOLEAN NOT NULL DEFAULT true;
ALTER TABLE "User" ADD COLUMN "pushMovements" BOOLEAN NOT NULL DEFAULT true;

CREATE TYPE "PushDeliveryStatus" AS ENUM ('sent', 'skipped', 'failed');

CREATE TABLE "PushDevice" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "token" TEXT NOT NULL,
    "platform" VARCHAR(10) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "lastSeenAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "PushDevice_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "PushDevice_token_key" ON "PushDevice"("token");
CREATE INDEX "PushDevice_userId_idx" ON "PushDevice"("userId");
ALTER TABLE "PushDevice" ADD CONSTRAINT "PushDevice_userId_fkey"
    FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "PushDelivery" (
    "id" TEXT NOT NULL,
    "notificationId" TEXT NOT NULL,
    "status" "PushDeliveryStatus" NOT NULL,
    "ticketIds" TEXT[],
    "receiptsCheckedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "PushDelivery_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "PushDelivery_notificationId_key" ON "PushDelivery"("notificationId");
CREATE INDEX "PushDelivery_status_createdAt_idx" ON "PushDelivery"("status", "createdAt");

-- Notifications that exist before push: never pushed (no backlog on deploy).
INSERT INTO "PushDelivery" ("id", "notificationId", "status", "ticketIds")
SELECT gen_random_uuid()::text, "id", 'skipped', ARRAY[]::TEXT[] FROM "Notification";

COMMIT;
