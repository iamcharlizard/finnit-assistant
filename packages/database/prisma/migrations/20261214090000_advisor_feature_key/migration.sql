-- AI financial advisor: its AI feature key. The rest (tables, settings row)
-- is in 20261214090100_advisor_and_feature_flags, because a new enum value
-- can't be used in the transaction that added it.
-- Rollback: ../../../scripts/rollbacks/20261214090000_advisor.sql (covers both)
ALTER TYPE "AiFeatureKey" ADD VALUE IF NOT EXISTS 'financial_advisor';
