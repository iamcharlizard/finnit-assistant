import * as React from 'react';

import { offlineSync, type SyncStatus } from './sync-service';

/** The offline copy's state (connection, pending changes, conflicts), live. */
export function useSyncState(): SyncStatus {
  return React.useSyncExternalStore(
    (listener) => offlineSync.subscribe(listener),
    () => offlineSync.getStatus(),
  );
}

/** How many things wait for the user or the server (the header badge). */
export function waitingCount(status: SyncStatus): number {
  return status.pending.length + status.rejected.length + status.conflicts.length;
}
