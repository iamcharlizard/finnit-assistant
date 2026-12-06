-- Developer API: real sign-in sessions (their id travels in the tokens),
-- per-user API keys with scopes, and what each push device says about itself.
-- Rollback: ../../../scripts/rollbacks/20261210090000_sessions_api_keys_push_device_info.sql
BEGIN;

CREATE TABLE "UserSession" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "client" VARCHAR(10) NOT NULL,
    "deviceName" VARCHAR(100),
    "userAgent" VARCHAR(300),
    "ip" VARCHAR(64),
    "appVersion" VARCHAR(40),
    "tokenVersion" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "lastSeenAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "revokedAt" TIMESTAMP(3),
    CONSTRAINT "UserSession_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "UserSession_userId_revokedAt_idx" ON "UserSession"("userId", "revokedAt");
ALTER TABLE "UserSession" ADD CONSTRAINT "UserSession_userId_fkey"
    FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "ApiKey" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "name" VARCHAR(60) NOT NULL,
    "prefix" VARCHAR(20) NOT NULL,
    "keyHash" TEXT NOT NULL,
    "scopes" TEXT[],
    "expiresAt" TIMESTAMP(3),
    "lastUsedAt" TIMESTAMP(3),
    "revokedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "ApiKey_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "ApiKey_keyHash_key" ON "ApiKey"("keyHash");
CREATE INDEX "ApiKey_userId_idx" ON "ApiKey"("userId");
ALTER TABLE "ApiKey" ADD CONSTRAINT "ApiKey_userId_fkey"
    FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "PushDevice" ADD COLUMN "deviceName" VARCHAR(100);
ALTER TABLE "PushDevice" ADD COLUMN "model" VARCHAR(100);
ALTER TABLE "PushDevice" ADD COLUMN "osVersion" VARCHAR(40);
ALTER TABLE "PushDevice" ADD COLUMN "appVersion" VARCHAR(40);
ALTER TABLE "PushDevice" ADD COLUMN "sessionId" TEXT;
CREATE INDEX "PushDevice_sessionId_idx" ON "PushDevice"("sessionId");
ALTER TABLE "PushDevice" ADD CONSTRAINT "PushDevice_sessionId_fkey"
    FOREIGN KEY ("sessionId") REFERENCES "UserSession"("id") ON DELETE SET NULL ON UPDATE CASCADE;

COMMIT;
