import * as React from 'react';
import { ActivityIndicator } from 'react-native';
import { useTranslations } from 'use-intl';

import { TwPressable, TwView } from '@finnit/ui-native/lib/tw';
import { Icon } from '@finnit/ui-native/components/ui/icon';
import { Text } from '@finnit/ui-native/components/ui/text';
import { useToken } from '@finnit/ui-native/theme/theme-root';

import { SyncSheet } from './sync-sheet';
import { useSyncIndicator } from './use-sync-indicator';

/**
 * The sync cloud in the profile menu: crossed out without a connection,
 * an arrow while changes upload, red when something needs the user, a
 * check when everything is up to date. Opens the sync sheet ("Sincronizar
 * ahora", the last sync, what's pending).
 */
export function SyncStatusButton() {
  const t = useTranslations('offline');
  const { tone, icon, label, count, syncing } = useSyncIndicator();
  const [open, setOpen] = React.useState(false);
  const muted = useToken('--on-surface-variant');
  return (
    <>
      <TwPressable
        accessibilityRole="button"
        accessibilityLabel={`${t('button')}. ${label}`}
        onPress={() => setOpen(true)}
        className="size-11 items-center justify-center rounded-full bg-track active:bg-accent"
      >
        {syncing ? (
          <ActivityIndicator size="small" color={muted} />
        ) : (
          <Icon
            icon={icon}
            size={22}
            color={tone === 'attention' ? '--expense' : tone === 'synced' ? '--income' : '--on-surface-variant'}
          />
        )}
        {count > 0 ? (
          <TwView className="absolute -right-0.5 -top-0.5 size-4 items-center justify-center rounded-full bg-expense">
            <Text weight="bold" className="text-[9px] text-white">
              {count > 9 ? '9+' : String(count)}
            </Text>
          </TwView>
        ) : null}
      </TwPressable>
      {open ? <SyncSheet onClose={() => setOpen(false)} /> : null}
    </>
  );
}
