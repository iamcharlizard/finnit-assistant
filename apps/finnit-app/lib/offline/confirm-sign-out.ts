import { Alert } from 'react-native';

import { offlineSync } from './sync-service';

import type { useTranslations } from 'use-intl';

/** The `offline` messages. */
type T = ReturnType<typeof useTranslations<'offline'>>;

/**
 * Before signing out with changes or files the server doesn't have yet:
 * sync first (online), sign out keeping them on this phone (they upload
 * when this account signs in again), or sign out and delete them.
 * Resolves true when the caller should sign out.
 */
export async function confirmSignOut(t: T): Promise<boolean> {
  let count = offlineSync.pendingCount();
  if (count === 0) return true;

  const ask = (afterSync: boolean) =>
    new Promise<'sync' | 'keep' | 'delete' | 'cancel'>((resolve) => {
      const online = offlineSync.getStatus().online;
      Alert.alert(
        t(afterSync ? 'signOut.stillPendingTitle' : 'signOut.pendingTitle', { count }),
        t(online && !afterSync ? 'signOut.pendingMessage' : 'signOut.offlineMessage', { count }),
        [
          ...(online && !afterSync ? [{ text: t('signOut.syncFirst'), onPress: () => resolve('sync') }] : []),
          { text: t('signOut.keep'), onPress: () => resolve('keep') },
          { text: t('signOut.delete'), style: 'destructive' as const, onPress: () => resolve('delete') },
          { text: t('signOut.cancel'), style: 'cancel' as const, onPress: () => resolve('cancel') },
        ],
        { cancelable: true, onDismiss: () => resolve('cancel') },
      );
    });

  const confirmDelete = () =>
    new Promise<boolean>((resolve) => {
      Alert.alert(t('signOut.deleteTitle', { count }), t('signOut.deleteMessage'), [
        { text: t('signOut.cancel'), style: 'cancel', onPress: () => resolve(false) },
        { text: t('signOut.deleteConfirm'), style: 'destructive', onPress: () => resolve(true) },
      ]);
    });

  let choice = await ask(false);
  if (choice === 'sync') {
    await offlineSync.sync();
    count = offlineSync.pendingCount();
    if (count === 0) return true;
    choice = await ask(true);
  }
  if (choice === 'keep') return true;
  if (choice === 'delete') {
    if (!(await confirmDelete())) return false;
    await offlineSync.forget();
    return true;
  }
  return false;
}
