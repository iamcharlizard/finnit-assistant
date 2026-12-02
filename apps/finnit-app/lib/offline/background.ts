import * as BackgroundTask from 'expo-background-task';
import * as TaskManager from 'expo-task-manager';

import { graphqlClient } from '@/lib/graphql/client';
import { rawRunner } from '@/lib/graphql/raw-runner';
import { readItem } from '@/lib/session/storage';
import { localResetPending } from './reset-local-data';
import { offlineSync } from './sync-service';

/** Uploads what waits on the phone and brings what changed, with the app closed. */
export const OFFLINE_SYNC_TASK = 'finnit-offline-sync';

/** Minutes; the system decides when it actually runs (iOS usually less often). */
const MINIMUM_INTERVAL = 15;

// Defined when the bundle loads (also when the system wakes the app in the
// background), so this module is imported by the root layout.
TaskManager.defineTask(OFFLINE_SYNC_TASK, async () => {
  try {
    // Only with a session: signed out, the changes wait for the next sign-in.
    const userId = readItem('lastUser');
    if (!userId || !readItem('accessToken')) return BackgroundTask.BackgroundTaskResult.Success;
    // Installed with "Reset local data" and not opened yet: that copy goes first.
    if (localResetPending()) return BackgroundTask.BackgroundTaskResult.Success;
    if (!offlineSync.store || offlineSync.userId !== userId) {
      await offlineSync.start(userId, rawRunner(() => graphqlClient));
    }
    await offlineSync.sync();
    return BackgroundTask.BackgroundTaskResult.Success;
  } catch {
    return BackgroundTask.BackgroundTaskResult.Failed;
  }
});

/** Schedules it (once is enough: the system keeps it until it's unregistered). */
export async function registerOfflineSync(): Promise<void> {
  try {
    const status = await BackgroundTask.getStatusAsync();
    if (status !== BackgroundTask.BackgroundTaskStatus.Available) return;
    if (await TaskManager.isTaskRegisteredAsync(OFFLINE_SYNC_TASK)) return;
    await BackgroundTask.registerTaskAsync(OFFLINE_SYNC_TASK, { minimumInterval: MINIMUM_INTERVAL });
  } catch {
    // Background refresh off for the app: it syncs when opened.
  }
}
