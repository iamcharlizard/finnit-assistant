import * as React from 'react';
import { AppState } from 'react-native';
import { useRouter } from 'expo-router';
import { useTranslations } from 'use-intl';
import { useClient } from 'urql';

import { MARK_READ_MUTATION } from '@finnit/core/notifications/view';
import { useTour } from '@finnit/ui-native/components/tour/tour-context';

import { rawRunner } from '@/lib/graphql/raw-runner';
import { emitNotificationsChanged } from '@/lib/notifications/events';
import { onboardingSeen, onOnboardingSeen } from '@/lib/onboarding/onboarding';
import { emitTransactionsChanged } from '@/lib/transactions/events';
import { requestWidgetSync } from '@/lib/widget/sync';

import { loadNotifications, type NotificationsModule } from './native';
import {
  askPushPermission,
  configurePushHandling,
  mayPromptForPush,
  pushPermission,
  registerPushDevice,
  type PushPermission,
} from './push';
import { pushData, pushEffects, pushHref, TEST_PUSH } from './routing';

type NotificationResponse = NonNullable<ReturnType<NotificationsModule['getLastNotificationResponse']>>;

/** Pushes already opened (a cold start's tap is also reported by the listener). */
const handled = new Set<string>();

/** The runner and the Android channel's name, shared by the hooks below. */
function usePushRunner() {
  const client = useClient();
  const run = React.useMemo(() => rawRunner(() => client), [client]);
  const channelName = useTranslations('settings.push')('section');
  return { run, channelName };
}

/** Registers this device again (no prompt): after the permission changes, from Configuración. */
export function useRegisterPush() {
  const { run, channelName } = usePushRunner();
  return React.useCallback(() => registerPushDevice(run, channelName), [run, channelName]);
}

/**
 * While signed in: keeps this device registered for pushes (each start,
 * each return to the foreground, a new token), refreshes what's on screen
 * when one arrives with the app open, and opens the right screen when one
 * is tapped (also the tap that launched the app).
 */
export function usePushNotifications(enabled: boolean) {
  const router = useRouter();
  const { run, channelName } = usePushRunner();

  React.useEffect(() => {
    const mod = loadNotifications();
    if (!enabled || !mod) return;
    configurePushHandling();

    const register = () => void registerPushDevice(run, channelName);
    register();
    const appState = AppState.addEventListener('change', (state) => {
      if (state === 'active') register();
    });
    const tokenChanged = mod.addPushTokenListener(register);

    const received = mod.addNotificationReceivedListener((notification) => {
      const { type } = pushData(notification.request.content.data);
      // A test push is no notification: nothing on screen changed.
      if (type === TEST_PUSH) return;
      emitNotificationsChanged();
      const effects = pushEffects(type);
      if (effects.transactions) emitTransactionsChanged();
      if (effects.widget) requestWidgetSync();
    });

    const open = (response: NotificationResponse) => {
      const id = response.notification.request.identifier;
      if (response.actionIdentifier !== mod.DEFAULT_ACTION_IDENTIFIER || handled.has(id)) return;
      handled.add(id);
      try {
        mod.clearLastNotificationResponse();
      } catch {
        // Older native code: the response just stays.
      }
      const data = pushData(response.notification.request.content.data);
      const href = pushHref(data);
      // The list is a sheet over Inicio (only Inicio has the bell).
      if (href === '/notifications') {
        router.navigate('/dashboard');
        router.push('/notifications');
      } else if (href) router.push(href);
      if (data.notificationId) {
        void run(MARK_READ_MUTATION, { id: data.notificationId })
          .then(() => emitNotificationsChanged())
          .catch(() => undefined);
      }
    };
    const tapped = mod.addNotificationResponseReceivedListener(open);

    // Launched by a tap: once the screens under the session are mounted.
    let launchTimer: ReturnType<typeof setTimeout> | undefined;
    let launch: NotificationResponse | null = null;
    try {
      launch = mod.getLastNotificationResponse();
    } catch {
      launch = null;
    }
    if (launch) {
      const response = launch;
      launchTimer = setTimeout(() => open(response), 500);
    }

    return () => {
      clearTimeout(launchTimer);
      appState.remove();
      tokenChanged.remove();
      received.remove();
      tapped.remove();
    };
  }, [enabled, run, channelName, router]);
}

/** Wait after the welcome slides (and the tour) before the system's prompt shows. */
const PROMPT_DELAY_MS = 2500;

/**
 * Asks for the notifications permission once per device, at a calm moment:
 * signed in, past the welcome slides and not during the tour (it waits for
 * the tour to end). Never again once answered (Configuración can still ask,
 * or send the user to the system settings when denied).
 */
export function usePushPrompt() {
  const tour = useTour();
  const touring = tour?.active ?? false;
  const register = useRegisterPush();
  const [seen, setSeen] = React.useState(onboardingSeen);
  const done = React.useRef(false);

  React.useEffect(() => onOnboardingSeen(() => setSeen(true)), []);

  React.useEffect(() => {
    if (!seen || touring || done.current || !loadNotifications() || !mayPromptForPush()) return;
    const timer = setTimeout(() => {
      // The slides may have been brought back meanwhile (dev reset), or the app left.
      if (!onboardingSeen()) {
        setSeen(false);
        return;
      }
      if (AppState.currentState !== 'active') return;
      done.current = true;
      void (async () => {
        const { permission } = await pushPermission();
        if (permission !== 'undetermined') return;
        if ((await askPushPermission()) === 'granted') await register();
      })();
    }, PROMPT_DELAY_MS);
    return () => clearTimeout(timer);
  }, [seen, touring, register]);
}

/** The notifications permission, read again whenever the app comes back (from the system settings). */
export function usePushPermission() {
  const [state, setState] = React.useState<{ permission: PushPermission; canAsk: boolean } | null>(null);
  const refresh = React.useCallback(async () => {
    const next = await pushPermission();
    setState(next);
    return next.permission;
  }, []);
  React.useEffect(() => {
    let live = true;
    const read = () =>
      void pushPermission().then((next) => {
        if (live) setState(next);
      });
    read();
    const subscription = AppState.addEventListener('change', (appState) => {
      if (appState === 'active') read();
    });
    return () => {
      live = false;
      subscription.remove();
    };
  }, []);
  return { state, refresh };
}
