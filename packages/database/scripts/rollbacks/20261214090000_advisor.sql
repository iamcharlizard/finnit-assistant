-- Rollback for migrations 20261214090000_advisor_feature_key and
-- 20261214090100_advisor_and_feature_flags: removes the AI advisor (its
-- conversations, proposed actions and usage), feature flags, the advisor
-- consent and quota columns, and the financial_advisor AI feature
-- (Postgres can't drop an enum value, so AiFeatureKey is recreated).
-- Loses: every advisor conversation, every feature flag and its user list.
-- Usage: psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f scripts/rollbacks/20261214090000_advisor.sql

BEGIN;
DROP TABLE IF EXISTS "AdvisorQuotaEntry";
DROP TABLE IF EXISTS "AdvisorUsage";
DROP TABLE IF EXISTS "AdvisorAction";
DROP TABLE IF EXISTS "AdvisorMessage";
DROP TABLE IF EXISTS "AdvisorConversation";
DROP TABLE IF EXISTS "FeatureFlagUser";
DROP TABLE IF EXISTS "FeatureFlag";
DROP TYPE IF EXISTS "AdvisorActionStatus";
DROP TYPE IF EXISTS "AdvisorMessageStatus";
DROP TYPE IF EXISTS "AdvisorMessageRole";
DROP TYPE IF EXISTS "FeatureFlagMode";

ALTER TABLE "User"
  DROP COLUMN IF EXISTS "advisorConsentAt",
  DROP COLUMN IF EXISTS "advisorDailyMessages",
  DROP COLUMN IF EXISTS "advisorMonthlyMessages";
ALTER TABLE "GlobalSettings"
  DROP COLUMN IF EXISTS "advisorDailyMessages",
  DROP COLUMN IF EXISTS "advisorMonthlyMessages";

DELETE FROM "AiFeature" WHERE "key" = 'financial_advisor';
ALTER TYPE "AiFeatureKey" RENAME TO "AiFeatureKey_old";
CREATE TYPE "AiFeatureKey" AS ENUM ('statement_parsing', 'transaction_categorization', 'recurring_classification', 'receipt_parsing', 'translation', 'screenshot_parsing', 'alias_pattern', 'recurring_essentials');
ALTER TABLE "AiFeature" ALTER COLUMN "key" TYPE "AiFeatureKey" USING "key"::text::"AiFeatureKey";
DROP TYPE "AiFeatureKey_old";

DELETE FROM "_prisma_migrations" WHERE "migration_name" IN ('20261214090000_advisor_feature_key', '20261214090100_advisor_and_feature_flags');
COMMIT;
