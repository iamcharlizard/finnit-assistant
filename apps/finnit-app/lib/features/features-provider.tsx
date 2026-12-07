import * as React from 'react';
import { AppState } from 'react-native';
import { useQuery } from 'urql';

import { hasFeature, type FeatureKey } from '@finnit/core/features/keys';
import { MY_FEATURES_QUERY, type MyFeaturesData } from '@finnit/core/features/request';

import { useAuth } from '@/contexts/AuthContext';
import { readItem, writeItem } from '@/lib/session/storage';

const FeaturesContext = React.createContext<readonly string[]>([]);

const NONE: readonly string[] = [];

/** The keys saved for this user last time (none for another user or unreadable). */
function savedFeatures(userId: string | undefined): readonly string[] {
  if (!userId) return NONE;
  try {
    const saved = JSON.parse(readItem('features') ?? 'null') as {
      userId?: unknown;
      keys?: unknown;
    } | null;
    if (saved?.userId !== userId || !Array.isArray(saved.keys)) return NONE;
    return saved.keys.filter((key): key is string => typeof key === 'string');
  } catch {
    return NONE;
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
  const features = fresh ?? saved;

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
  return React.useContext(FeaturesContext);
}

export function useFeature(key: FeatureKey): boolean {
  return hasFeature(React.useContext(FeaturesContext), key);
}
