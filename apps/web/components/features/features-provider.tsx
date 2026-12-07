'use client';

import * as React from 'react';

import { hasFeature, type FeatureKey } from '@finnit/core/features/keys';

const FeaturesContext = React.createContext<readonly string[]>([]);

/**
 * The feature flags on for the signed-in user on the web (`myFeatures`),
 * loaded on the server by the (app) layout. A page behind a flag also
 * checks it on the server (notFound()) — hiding its link is not enough.
 */
export function FeaturesProvider({
  features,
  children,
}: {
  features: readonly string[];
  children: React.ReactNode;
}) {
  return <FeaturesContext value={features}>{children}</FeaturesContext>;
}

/** Every key turned on (keys this build doesn't know yet included). */
export function useFeatures(): readonly string[] {
  return React.use(FeaturesContext);
}

export function useFeature(key: FeatureKey): boolean {
  return hasFeature(React.use(FeaturesContext), key);
}
