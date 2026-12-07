-- AI financial advisor and feature flags.
-- FeatureFlag / FeatureFlagUser: who sees a feature being rolled out, per
-- environment (each environment's database keeps its own rows).
-- AdvisorConversation / AdvisorMessage / AdvisorAction / AdvisorUsage /
-- AdvisorQuotaEntry (counted messages, kept when a chat is deleted): the
-- advisor's chats (online only, not synced), the changes it proposed (run
-- only when the user confirms) and tokens per model call.
-- User.advisorConsentAt and the quota (GlobalSettings defaults, User overrides).
-- The financial_advisor AI feature starts off.
-- Rollback: ../../../scripts/rollbacks/20261214090000_advisor.sql (covers both)
BEGIN;
-- CreateEnum
CREATE TYPE "FeatureFlagMode" AS ENUM ('off', 'users', 'everyone');

-- CreateEnum
CREATE TYPE "AdvisorMessageRole" AS ENUM ('user', 'assistant');

-- CreateEnum
CREATE TYPE "AdvisorMessageStatus" AS ENUM ('pending', 'complete', 'error', 'cancelled');

-- CreateEnum
CREATE TYPE "AdvisorActionStatus" AS ENUM ('proposed', 'confirmed', 'rejected', 'expired', 'failed');


-- AlterTable
ALTER TABLE "User" ADD COLUMN     "advisorConsentAt" TIMESTAMP(3),
ADD COLUMN     "advisorDailyMessages" INTEGER,
ADD COLUMN     "advisorMonthlyMessages" INTEGER;

-- AlterTable
ALTER TABLE "GlobalSettings" ADD COLUMN     "advisorDailyMessages" INTEGER NOT NULL DEFAULT 30,
ADD COLUMN     "advisorMonthlyMessages" INTEGER NOT NULL DEFAULT 300;

-- CreateTable
CREATE TABLE "FeatureFlag" (
    "key" VARCHAR(60) NOT NULL,
    "mode" "FeatureFlagMode" NOT NULL DEFAULT 'off',
    "platforms" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "minAppVersion" VARCHAR(20),
    "updatedById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "FeatureFlag_pkey" PRIMARY KEY ("key")
);

-- CreateTable
CREATE TABLE "FeatureFlagUser" (
    "flagKey" VARCHAR(60) NOT NULL,
    "userId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "FeatureFlagUser_pkey" PRIMARY KEY ("flagKey","userId")
);

-- CreateTable
CREATE TABLE "AdvisorConversation" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "title" VARCHAR(120),
    "refs" JSONB NOT NULL DEFAULT '{}',
    "lastMessageAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "AdvisorConversation_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AdvisorMessage" (
    "id" TEXT NOT NULL,
    "conversationId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "seq" INTEGER NOT NULL,
    "role" "AdvisorMessageRole" NOT NULL,
    "text" TEXT,
    "answer" JSONB,
    "parts" JSONB,
    "blocks" JSONB,
    "facts" JSONB,
    "status" "AdvisorMessageStatus" NOT NULL DEFAULT 'complete',
    "counted" BOOLEAN NOT NULL DEFAULT false,
    "aiModelId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AdvisorMessage_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AdvisorAction" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "conversationId" TEXT NOT NULL,
    "messageId" TEXT,
    "type" VARCHAR(40) NOT NULL,
    "payload" JSONB NOT NULL,
    "preview" JSONB NOT NULL,
    "targetId" TEXT,
    "targetVersion" INTEGER,
    "status" "AdvisorActionStatus" NOT NULL DEFAULT 'proposed',
    "result" JSONB,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "decidedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AdvisorAction_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AdvisorUsage" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "conversationId" TEXT,
    "messageId" TEXT,
    "aiModelId" TEXT,
    "provider" "AiProvider" NOT NULL,
    "modelId" TEXT NOT NULL,
    "inputTokens" INTEGER NOT NULL DEFAULT 0,
    "outputTokens" INTEGER NOT NULL DEFAULT 0,
    "cachedTokens" INTEGER NOT NULL DEFAULT 0,
    "latencyMs" INTEGER NOT NULL DEFAULT 0,
    "status" VARCHAR(20) NOT NULL,
    "flags" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AdvisorUsage_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "FeatureFlagUser_userId_idx" ON "FeatureFlagUser"("userId");

-- CreateIndex
CREATE INDEX "AdvisorConversation_userId_lastMessageAt_idx" ON "AdvisorConversation"("userId", "lastMessageAt");

-- CreateIndex
CREATE INDEX "AdvisorMessage_userId_counted_createdAt_idx" ON "AdvisorMessage"("userId", "counted", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "AdvisorMessage_conversationId_seq_key" ON "AdvisorMessage"("conversationId", "seq");

-- CreateIndex
CREATE INDEX "AdvisorAction_conversationId_idx" ON "AdvisorAction"("conversationId");

-- CreateIndex
CREATE INDEX "AdvisorAction_userId_status_idx" ON "AdvisorAction"("userId", "status");

-- CreateIndex
CREATE INDEX "AdvisorUsage_userId_createdAt_idx" ON "AdvisorUsage"("userId", "createdAt");

-- AddForeignKey
ALTER TABLE "FeatureFlag" ADD CONSTRAINT "FeatureFlag_updatedById_fkey" FOREIGN KEY ("updatedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FeatureFlagUser" ADD CONSTRAINT "FeatureFlagUser_flagKey_fkey" FOREIGN KEY ("flagKey") REFERENCES "FeatureFlag"("key") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FeatureFlagUser" ADD CONSTRAINT "FeatureFlagUser_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AdvisorConversation" ADD CONSTRAINT "AdvisorConversation_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AdvisorMessage" ADD CONSTRAINT "AdvisorMessage_conversationId_fkey" FOREIGN KEY ("conversationId") REFERENCES "AdvisorConversation"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AdvisorMessage" ADD CONSTRAINT "AdvisorMessage_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AdvisorMessage" ADD CONSTRAINT "AdvisorMessage_aiModelId_fkey" FOREIGN KEY ("aiModelId") REFERENCES "AiModel"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AdvisorAction" ADD CONSTRAINT "AdvisorAction_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AdvisorAction" ADD CONSTRAINT "AdvisorAction_conversationId_fkey" FOREIGN KEY ("conversationId") REFERENCES "AdvisorConversation"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AdvisorAction" ADD CONSTRAINT "AdvisorAction_messageId_fkey" FOREIGN KEY ("messageId") REFERENCES "AdvisorMessage"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AdvisorUsage" ADD CONSTRAINT "AdvisorUsage_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AdvisorUsage" ADD CONSTRAINT "AdvisorUsage_conversationId_fkey" FOREIGN KEY ("conversationId") REFERENCES "AdvisorConversation"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AdvisorUsage" ADD CONSTRAINT "AdvisorUsage_aiModelId_fkey" FOREIGN KEY ("aiModelId") REFERENCES "AiModel"("id") ON DELETE SET NULL ON UPDATE CASCADE;


-- CreateTable
CREATE TABLE "AdvisorQuotaEntry" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "messageId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AdvisorQuotaEntry_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "AdvisorQuotaEntry_messageId_key" ON "AdvisorQuotaEntry"("messageId");

-- CreateIndex
CREATE INDEX "AdvisorQuotaEntry_userId_createdAt_idx" ON "AdvisorQuotaEntry"("userId", "createdAt");

-- AddForeignKey
ALTER TABLE "AdvisorQuotaEntry" ADD CONSTRAINT "AdvisorQuotaEntry_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

INSERT INTO "AiFeature" ("key", "enabled", "useFallbacks", "updatedAt")
VALUES ('financial_advisor', false, true, CURRENT_TIMESTAMP)
ON CONFLICT ("key") DO NOTHING;
COMMIT;
