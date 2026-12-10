import { useTranslations } from 'use-intl';
import { CloudAlert, CloudCheck, CloudOff, CloudUpload, type LucideIcon } from 'lucide-react-native';

import { useFileJobs, useSyncState, waitingCount } from '@/lib/offline/use-sync-state';

/** How syncing goes, in one word: the avatar's badge and the profile's cloud. */
export type SyncTone = 'synced' | 'pending' | 'offline' | 'attention';

/**
 * The sync status as the header shows it: an icon, a tone (its color) and
 * a short label for screen readers, plus what waits to upload.
 */
export function useSyncIndicator(): {
  tone: SyncTone;
  icon: LucideIcon;
  label: string;
  count: number;
  syncing: boolean;
} {
  const t = useTranslations('offline');
  const status = useSyncState();
  const files = useFileJobs();
  const count = waitingCount(status, files);
  const needsUser =
    status.conflicts.length > 0 ||
    status.rejected.length > 0 ||
    files.some((f) => f.status === 'ready' || f.status === 'failed');
  const syncing = status.online && (status.syncing || status.progress !== null);

  if (!status.online) return { tone: 'offline', icon: CloudOff, label: t('offline'), count, syncing: false };
  if (needsUser) return { tone: 'attention', icon: CloudAlert, label: t('needsAttention'), count, syncing };
  if (count > 0 || status.signedOut || syncing) {
    return {
      tone: 'pending',
      icon: CloudUpload,
      label: count > 0 ? t('pendingTitle', { count }) : t('syncing'),
      count,
      syncing,
    };
  }
  return { tone: 'synced', icon: CloudCheck, label: t('nothingPending'), count, syncing: false };
}
