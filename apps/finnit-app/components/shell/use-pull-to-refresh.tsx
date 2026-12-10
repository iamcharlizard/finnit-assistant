import * as React from 'react';
import { View } from 'react-native';
import { useSharedValue, withTiming, type SharedValue } from 'react-native-reanimated';
import { useTranslations } from 'use-intl';

import { LogoSpinner } from '@finnit/ui-native/components/ui/logo-spinner';
import { toast } from '@finnit/ui-native/components/ui/toaster';

import { offlineSync } from '@/lib/offline/sync-service';

/** How far to pull for the mark to finish its first 120° turn. */
export const PULL_FULL = 80;
/** The room the pull opens above the content (iOS holds about this much while refreshing). */
const PULL_AREA = 64;
/** How long a pull waits for the sync, then for the screen's data (ms). */
const SYNC_WAIT = 4000;
const LOAD_WAIT = 8000;

/**
 * A Screen's pull to refresh: it syncs the offline copy, then reloads the
 * screen, and says how it went. `pull` is how far the content is pulled
 * (0 → 1 at PULL_FULL), for the mark.
 */
export function usePullToRefresh({
  refreshing,
  onRefresh,
}: {
  refreshing: boolean;
  onRefresh?: () => void | Promise<unknown>;
}): { pull: SharedValue<number>; pulling: boolean; pullToRefresh: () => Promise<void> } {
  const t = useTranslations();
  const pull = useSharedValue(0);
  // Only a pull shows the loader: refreshes after an edit stay quiet. It
  // stays while the pull syncs and the screen reloads, each with its time
  // limit: a reload that never ends (a request left hanging) doesn't keep it.
  const [pulled, setPulled] = React.useState(false);
  const [busy, setBusy] = React.useState(false);
  const pulling = pulled && busy;
  // When it all ends, forget the pull (state adjusted during render).
  if (pulled && !busy) setPulled(false);
  // The screen's own "still loading", read by the pull after it awaited.
  const refreshingNow = React.useRef(refreshing);
  React.useEffect(() => {
    refreshingNow.current = refreshing;
  }, [refreshing]);
  // And put the mark away: the scroll view may settle back (a snap point, a
  // locked scroll) without a last scroll event, which would leave it shown.
  React.useEffect(() => {
    if (!pulling) pull.set(withTiming(0, { duration: 200 }));
  }, [pulling, pull]);

  async function pullToRefresh() {
    setPulled(true);
    setBusy(true);
    // With the offline copy, screens read the phone: pulling brings what
    // changed on the server first (a long sync doesn't hold the loader).
    const synced = await within(offlineSync.sync(), SYNC_WAIT, 'slow' as const);
    const started = Date.now();
    const loaded = await within(
      Promise.resolve(onRefresh?.()).catch(() => false),
      LOAD_WAIT,
      undefined,
    );
    // Screens whose reload returns nothing say it with `refreshing`: wait for
    // it too, within the same limit (after a render, so it has turned on).
    await new Promise((resolve) => setTimeout(resolve, 150));
    await waitFor(() => !refreshingNow.current, LOAD_WAIT - (Date.now() - started));
    setBusy(false);
    // Always say how it went: the loader alone doesn't tell.
    if (synced === 'offline') toast.warning(t('common.refresh.offline'));
    else if (synced === 'error' || loaded === false)
      toast.error(t('common.refresh.failed'), { description: t('common.refresh.failedHint') });
    else if (synced === 'slow') toast.info(t('common.refresh.slow'));
    else toast.success(t('common.refresh.done'));
  }

  return { pull, pulling, pullToRefresh };
}

/** The Finnit mark above the content: it turns with the pull and spins while refreshing. */
export function PullMark({ pull, pulling }: { pull: SharedValue<number>; pulling: boolean }) {
  return (
    <View
      pointerEvents="none"
      style={{
        position: 'absolute',
        top: 0,
        left: 0,
        right: 0,
        height: PULL_AREA,
        alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      <LogoSpinner size={32} spinning={pulling} progress={pull} />
    </View>
  );
}

/** Resolves once `done()` is true, or after `ms`. */
function waitFor(done: () => boolean, ms: number): Promise<void> {
  return new Promise((resolve) => {
    const until = Date.now() + ms;
    const check = () => {
      if (done() || Date.now() >= until) resolve();
      else setTimeout(check, 100);
    };
    check();
  });
}

/** `promise`'s value, or `fallback` when it takes longer than `ms`. */
function within<T, F>(promise: Promise<T>, ms: number, fallback: F): Promise<T | F> {
  return Promise.race([
    promise.catch(() => fallback),
    new Promise<F>((resolve) => setTimeout(() => resolve(fallback), ms)),
  ]);
}
