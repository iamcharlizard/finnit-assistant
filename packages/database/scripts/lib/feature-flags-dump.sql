-- Prints SQL that puts this database's feature flags back (FeatureFlag and
-- FeatureFlagUser, one statement per line): flags are per environment, so
-- db-promote.sh and db-refresh-testing.sh save the target's before the swap
-- and run the output on the incoming copy. Users missing in the copy are
-- skipped (and an editor that is missing becomes null). Only run it when the
-- FeatureFlag table exists (see save_feature_flags in remote-db.sh).
SELECT 'DELETE FROM "FeatureFlagUser";';
SELECT 'DELETE FROM "FeatureFlag";';
SELECT format(
  'INSERT INTO "FeatureFlag" ("key", "mode", "platforms", "minAppVersion", "updatedById", "createdAt", "updatedAt") VALUES (%L, %L, %L, %L, (SELECT "id" FROM "User" WHERE "id" = %L), %L, %L);',
  "key", "mode", "platforms", "minAppVersion", "updatedById", "createdAt", "updatedAt"
)
FROM "FeatureFlag"
ORDER BY "key";
SELECT format(
  'INSERT INTO "FeatureFlagUser" ("flagKey", "userId", "createdAt") SELECT %L, "id", %L FROM "User" WHERE "id" = %L;',
  "flagKey", "createdAt", "userId"
)
FROM "FeatureFlagUser"
ORDER BY "flagKey", "userId";
