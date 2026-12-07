import type { FeatureMode, FeaturePlatform } from '@finnit/core/features/keys';

/** Admin panel, Configuración global → Funciones: GraphQL documents and types. */

export interface FeatureFlagMember {
  id: string;
  name: string;
  email: string;
}

export interface FeatureFlag {
  key: string;
  description: string;
  mode: FeatureMode;
  /** Empty: every platform. */
  platforms: FeaturePlatform[];
  minAppVersion: string | null;
  users: FeatureFlagMember[];
  updatedAt: string;
}

export interface FeatureFlagsData {
  featureFlags: FeatureFlag[];
}

export interface FeatureFlagInput {
  mode: FeatureMode;
  platforms: FeaturePlatform[];
  minAppVersion: string | null;
}

const FIELDS =
  'key description mode platforms minAppVersion users { id name email } updatedAt';

export const FEATURE_FLAGS_QUERY = `query FeatureFlags { featureFlags { ${FIELDS} } }`;

export const UPDATE_FEATURE_FLAG_MUTATION = `mutation UpdateFeatureFlag($key: String!, $input: UpdateFeatureFlagInput!) {
  updateFeatureFlag(key: $key, input: $input) { ${FIELDS} }
}`;

export const SET_FEATURE_FLAG_USERS_MUTATION = `mutation SetFeatureFlagUsers($key: String!, $userIds: [ID!]!) {
  setFeatureFlagUsers(key: $key, userIds: $userIds) { ${FIELDS} }
}`;

/** A minimum app version the API accepts: "2", "2.4" or "2.4.1". */
export const MIN_APP_VERSION_PATTERN = /^\d{1,5}(\.\d{1,5}){0,2}$/;

export function isValidMinAppVersion(value: string): boolean {
  const trimmed = value.trim();
  return trimmed === '' || MIN_APP_VERSION_PATTERN.test(trimmed);
}

/** The editable part of a flag, to compare a draft with what is saved. */
export function flagInputOf(flag: FeatureFlag): FeatureFlagInput {
  return {
    mode: flag.mode,
    platforms: [...flag.platforms].sort(),
    minAppVersion: flag.minAppVersion?.trim() || null,
  };
}

export function sameFlagInput(a: FeatureFlagInput, b: FeatureFlagInput) {
  return (
    a.mode === b.mode &&
    a.minAppVersion === b.minAppVersion &&
    [...a.platforms].sort().join() === [...b.platforms].sort().join()
  );
}
