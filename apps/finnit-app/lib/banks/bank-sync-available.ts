import * as React from 'react';
import { useQuery } from 'urql';

import { useAuth } from '@/contexts/AuthContext';
import { BANK_SYNC_AVAILABLE_QUERY, type BankSyncAvailableResult } from '@/lib/graphql/queries/bank-connect';
import { readItem, writeItem } from '@/lib/session/storage';

/** What the API answered last time for this user, or null. */
function savedAvailability(userId: string | undefined): boolean | null {
  if (!userId) return null;
  try {
    const saved = JSON.parse(readItem('bankSync') ?? 'null') as { userId?: unknown; available?: unknown } | null;
    return saved?.userId === userId && typeof saved.available === 'boolean' ? saved.available : null;
  } catch {
    return null;
  }
}

/**
 * Whether to offer connecting a bank (`bankSyncAvailable`): false only once
 * the API said bank sync is off for the platform (an admin turned it off or
 * it isn't configured), now or last time — the answer is saved per user, so
 * a start without a connection doesn't make "Conectar banco" flicker. While
 * unknown, shown as before. urql shares one request among the screens.
 */
export function useCanConnectBank(): boolean {
  const { user } = useAuth();
  const userId = user?.id;
  const [{ data }] = useQuery<BankSyncAvailableResult>({
    query: BANK_SYNC_AVAILABLE_QUERY,
    pause: !userId,
    requestPolicy: 'cache-and-network',
  });
  const saved = React.useMemo(() => savedAvailability(userId), [userId]);
  const fresh = data?.bankSyncAvailable;

  React.useEffect(() => {
    if (userId && typeof fresh === 'boolean' && fresh !== saved) {
      void writeItem('bankSync', JSON.stringify({ userId, available: fresh }));
    }
  }, [userId, fresh, saved]);

  return (fresh ?? saved) !== false;
}
