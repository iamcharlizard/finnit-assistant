-- Messages from the public support page (/support): who wrote, about what,
-- and how admins are handling it (answered by email by hand). Admins get a
-- push switch of their own for them (User.pushSupport).
-- Rollback: ../../../scripts/rollbacks/20261208090000_support_requests.sql
BEGIN;

-- AlterTable
ALTER TABLE "User" ADD COLUMN "pushSupport" BOOLEAN NOT NULL DEFAULT true;

-- CreateEnum
CREATE TYPE "SupportTopic" AS ENUM ('account_access', 'banks', 'app_bug', 'privacy', 'other');

-- CreateEnum
CREATE TYPE "SupportRequestStatus" AS ENUM ('new', 'in_progress', 'resolved');

-- CreateTable
CREATE TABLE "SupportRequest" (
    "id" TEXT NOT NULL,
    "name" VARCHAR(120) NOT NULL,
    "email" VARCHAR(254) NOT NULL,
    "topic" "SupportTopic" NOT NULL,
    "message" VARCHAR(4000) NOT NULL,
    "status" "SupportRequestStatus" NOT NULL DEFAULT 'new',
    "internalNote" VARCHAR(4000),
    "userId" TEXT,
    "locale" VARCHAR(5),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "SupportRequest_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "SupportRequest_status_createdAt_idx" ON "SupportRequest"("status", "createdAt");

-- CreateIndex
CREATE INDEX "SupportRequest_createdAt_idx" ON "SupportRequest"("createdAt");

-- CreateIndex
CREATE INDEX "SupportRequest_userId_idx" ON "SupportRequest"("userId");

-- AddForeignKey
ALTER TABLE "SupportRequest" ADD CONSTRAINT "SupportRequest_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

COMMIT;
