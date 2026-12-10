import { TwView } from '@finnit/ui-native/lib/tw';
import { Icon } from '@finnit/ui-native/components/ui/icon';
import { cn } from '@finnit/ui-native/lib/utils';

import { useSyncIndicator, type SyncTone } from './use-sync-indicator';

const BG: Record<SyncTone, string> = {
  synced: 'bg-income',
  pending: 'bg-on-surface-variant',
  offline: 'bg-on-surface-variant',
  attention: 'bg-expense',
};

/**
 * A small circle at the avatar's bottom right with the sync status: green
 * check up to date, grey arrow uploading, grey crossed out offline, red
 * when something needs the user. Read out with the avatar's label.
 */
export function SyncStatusBadge() {
  const { tone, icon } = useSyncIndicator();
  return (
    <TwView
      pointerEvents="none"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      className={cn(
        'absolute -bottom-0.5 -right-0.5 size-[18px] items-center justify-center rounded-full border-2 border-background',
        BG[tone],
      )}
    >
      <Icon icon={icon} size={10} color="--background" strokeWidth={2.5} />
    </TwView>
  );
}
