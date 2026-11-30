import * as React from 'react';

import { fileQueue, type FileJob } from './file-queue';
import { offlineSync, type SyncStatus } from './sync-service';

/** The offline copy's state (connection, pending changes, conflicts), live. */
export function useSyncState(): SyncStatus {
  return React.useSyncExternalStore(
    (listener) => offlineSync.subscribe(listener),
    () => offlineSync.getStatus(),
  );
}

/** How many things wait for the user or the server (the header badge). */
export function waitingCount(status: SyncStatus, files: FileJob[] = []): number {
  return status.pending.length + status.rejected.length + status.conflicts.length + files.length;
}

/** The files waiting to upload or to be reviewed, live. */
export function useFileJobs(): FileJob[] {
  return React.useSyncExternalStore(
    (listener) => fileQueue.subscribe(listener),
    () => fileQueue.list(),
  );
}
