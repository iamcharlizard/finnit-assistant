import * as React from 'react';
import { AppState } from 'react-native';
import { useQuery } from 'urql';

import { hasFeature, type FeatureKey } from '@finnit/core/features/keys';
import { MY_FEATURES_QUERY, type MyFeaturesData } from '@finnit/core/features/request';

import { useAuth } from '@/contexts/AuthContext';
import { readItem, writeItem } from '@/lib/session/storage';

interface FeaturesState {
  keys: readonly string[];
  /** False until the API answered or keys were saved for this user before. */
  known: boolean;
}

const NONE: readonly string[] = [];

const FeaturesContext = React.createContext<FeaturesState>({ keys: NONE, known: false });

/** The keys saved for this user last time (null: none saved for this user, or unreadable). */
function savedFeatures(userId: string | undefined): readonly string[] | null {
  if (!userId) return null;
  try {
    const saved = JSON.parse(readItem('features') ?? 'null') as {
      userId?: unknown;
      keys?: unknown;
    } | null;
    if (saved?.userId !== userId || !Array.isArray(saved.keys)) return null;
    return saved.keys.filter((key): key is string => typeof key === 'string');
  } catch {
    return null;
  }
}

/**
 * The feature flags on for the signed-in user on this phone (`myFeatures`;
 * the API reads the platform and app version from the request headers).
 * Starts with the last keys saved for this user, so a start without a
 * connection shows the same navigation; asked again when the app comes
 * back to the foreground. Mounted inside the session (urql client).
 */
export function FeaturesProvider({ children }: { children: React.ReactNode }) {
  const { user } = useAuth();
  const userId = user?.id;
  const [{ data }, reexecute] = useQuery<MyFeaturesData>({
    query: MY_FEATURES_QUERY,
    pause: !userId,
    requestPolicy: 'cache-and-network',
  });
  // What this user had last time, until the API answers.
  const saved = React.useMemo(() => savedFeatures(userId), [userId]);
  const fresh = data?.myFeatures;
  const features = React.useMemo<FeaturesState>(
    () => ({ keys: fresh ?? saved ?? NONE, known: !!(fresh ?? saved) }),
    [fresh, saved],
  );

  React.useEffect(() => {
    if (userId && fresh) void writeItem('features', JSON.stringify({ userId, keys: fresh }));
  }, [userId, fresh]);

  React.useEffect(() => {
    if (!userId) return;
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') reexecute({ requestPolicy: 'network-only' });
    });
    return () => subscription.remove();
  }, [userId, reexecute]);

  return <FeaturesContext.Provider value={features}>{children}</FeaturesContext.Provider>;
}

/** Every key turned on (keys this build doesn't know yet included). */
export function useFeatures(): readonly string[] {
  return React.useContext(FeaturesContext).keys;
}

export function useFeature(key: FeatureKey): boolean {
  return hasFeature(React.useContext(FeaturesContext).keys, key);
}

/**
 * `unknown` until the first answer (or a saved one) for this user, so a
 * screen behind a flag waits instead of leaving on a deep link.
 */
export function useFeatureState(key: FeatureKey): 'on' | 'off' | 'unknown' {
  const { keys, known } = React.useContext(FeaturesContext);
  if (hasFeature(keys, key)) return 'on';
  return known ? 'off' : 'unknown';
}
