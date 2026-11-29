import * as React from 'react';
import { ActivityIndicator } from 'react-native';
import { useTranslations } from 'use-intl';
import { CloudAlert, CloudOff, CloudUpload } from 'lucide-react-native';

import { TwPressable, TwView } from '@finnit/ui-native/lib/tw';
import { Icon } from '@finnit/ui-native/components/ui/icon';
import { Text } from '@finnit/ui-native/components/ui/text';
import { useToken } from '@finnit/ui-native/theme/theme-root';

import { useFileJobs, useSyncState, waitingCount } from '@/lib/offline/use-sync-state';
import { SyncSheet } from './sync-sheet';

/**
 * The header's cloud: crossed out without a connection, with what waits to
 * upload or for the user's decision. Hidden when online with nothing
 * pending. Opens the sync sheet.
 */
export function SyncStatusButton() {
  const t = useTranslations('offline');
  const status = useSyncState();
  const [open, setOpen] = React.useState(false);
  const muted = useToken('--on-surface-variant');
  const files = useFileJobs();
  const count = waitingCount(status, files);
  const needsUser =
    status.conflicts.length > 0 || status.rejected.length > 0 || files.some((f) => f.status === 'ready' || f.status === 'failed');
  const visible = !status.online || count > 0 || status.signedOut || status.progress !== null;
  if (!visible && !open) return null;
  return (
    <>
      {visible ? (
        <TwPressable
          accessibilityRole="button"
          accessibilityLabel={status.online ? t('button') : t('offline')}
          onPress={() => setOpen(true)}
          className="size-11 items-center justify-center rounded-full bg-track active:bg-accent"
        >
          {status.syncing && status.online ? (
            <ActivityIndicator size="small" color={muted} />
          ) : (
            <Icon
              icon={!status.online ? CloudOff : needsUser ? CloudAlert : CloudUpload}
              size={22}
              color={needsUser ? '--expense' : '--on-surface-variant'}
            />
          )}
          {count > 0 ? (
            <TwView className="absolute -right-0.5 -top-0.5 size-4 items-center justify-center rounded-full bg-[#ba1a1a]">
              <Text weight="bold" className="text-[9px] text-white">
                {count > 9 ? '9+' : String(count)}
              </Text>
            </TwView>
          ) : null}
        </TwPressable>
      ) : null}
      {open ? <SyncSheet onClose={() => setOpen(false)} /> : null}
    </>
  );
}
