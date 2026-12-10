import * as React from 'react';
import * as Updates from 'expo-updates';
import { CloudDownload } from 'lucide-react-native';
import { useTranslations } from 'use-intl';

import { toast } from '@finnit/ui-native/components/ui/toaster';

/** One toast per downloaded update: showing it again replaces it. */
const TOAST_ID = 'app-update';

/**
 * "Actualización lista · Reiniciar": an over-the-air update (EAS Update)
 * finished downloading while the app is open, shown as a toast that stays
 * until answered. The app never reloads on its own (it would cut a form or
 * a sync short); with "Después" the update applies on the next cold start.
 * Renders nothing in builds without updates (Finnit Dev, Expo Go,
 * development), where expo-updates' hook has nothing to report.
 */
export function UpdateBanner() {
  if (__DEV__ || !Updates.isEnabled) return null;
  return <PendingUpdateToast />;
}

function PendingUpdateToast() {
  const t = useTranslations('common.appUpdate');
  const { isUpdatePending, downloadedUpdate } = Updates.useUpdates();
  // "Después" (or the X) hides it for the update it was shown for; a newer one shows again.
  const shownFor = React.useRef<string | null>(null);
  const updateId = downloadedUpdate?.updateId ?? 'pending';

  React.useEffect(() => {
    if (!isUpdatePending || shownFor.current === updateId) return;
    shownFor.current = updateId;
    showUpdateToast(
      {
        title: t('ready'),
        description: t('readyBody'),
        restart: t('restart'),
        later: t('later'),
      },
      () =>
        void Updates.reloadAsync().catch(() =>
          // Rare (the update can't load): it still applies on the next cold start.
          toast.error(t('restartFailed'), { description: t('restartFailedHint') }),
        ),
    );
  }, [isUpdatePending, updateId, t]);

  return null;
}

/** The update toast itself (also used by Inicio's temporary notices demo). */
export function showUpdateToast(
  copy: { title: string; description: string; restart: string; later: string },
  onRestart: () => void = () => void Updates.reloadAsync().catch(() => undefined),
) {
  toast.info(copy.title, {
    id: TOAST_ID,
    icon: CloudDownload,
    description: copy.description,
    duration: null,
    actions: [
      { label: copy.restart, onPress: onRestart },
      { label: copy.later, onPress: () => undefined },
    ],
  });
}
