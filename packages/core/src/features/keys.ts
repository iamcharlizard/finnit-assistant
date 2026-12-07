/**
 * Feature flags: features being rolled out to some users per environment
 * (admin panel → Configuración global → Funciones). The API's catalog
 * (`modules/feature-flags/feature-flags.catalog.ts`) must list the same keys.
 */
export const FEATURE_KEYS = ['advisor'] as const;
export type FeatureKey = (typeof FEATURE_KEYS)[number];

export const FEATURE_PLATFORMS = ['web', 'ios', 'android'] as const;
export type FeaturePlatform = (typeof FEATURE_PLATFORMS)[number];

export const FEATURE_MODES = ['off', 'users', 'everyone'] as const;
export type FeatureMode = (typeof FEATURE_MODES)[number];

export function isFeatureKey(value: string): value is FeatureKey {
  return (FEATURE_KEYS as readonly string[]).includes(value);
}

/** Whether `key` is among the keys `myFeatures` returned. */
export function hasFeature(
  enabled: readonly string[] | null | undefined,
  key: FeatureKey,
): boolean {
  return !!enabled?.includes(key);
}
