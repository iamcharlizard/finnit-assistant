/**
 * Features that can be rolled out to some users (per environment: each
 * database keeps its own rows). A row is created for every key here on API
 * start, turned off; existing rows are never changed. Keep the keys in step
 * with `FEATURE_KEYS` in `@finnit/core/features/keys`.
 */
export const FEATURE_FLAG_CATALOG = [
  { key: 'advisor', description: 'AI financial advisor chat' },
] as const;

export type FeatureFlagKey = (typeof FEATURE_FLAG_CATALOG)[number]['key'];

export const FEATURE_FLAG_PLATFORMS = ['web', 'ios', 'android'] as const;
export type FeatureFlagPlatform = (typeof FEATURE_FLAG_PLATFORMS)[number];

export function isFeatureFlagKey(key: string): key is FeatureFlagKey {
  return FEATURE_FLAG_CATALOG.some((flag) => flag.key === key);
}

export function featureDescription(key: string): string {
  return (
    FEATURE_FLAG_CATALOG.find((flag) => flag.key === key)?.description ?? key
  );
}
