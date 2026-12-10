import { clientInfo } from '@/lib/device/client-info';
import type { GraphqlRunner } from '@/lib/offline/sync-service';
import { readItem, writeItem } from '@/lib/session/storage';

import { easProjectId, isPhysicalDevice, loadNotifications } from './native';

const REGISTER_MUTATION = `mutation RegisterPushDevice($input: RegisterPushDeviceInput!) {
  registerPushDevice(input: $input)
}`;
const UNREGISTER_MUTATION = `mutation UnregisterPushDevice($token: String!) {
  unregisterPushDevice(token: $token)
}`;

/** Android's channel for every push (the API sends without one; `defaultChannel` in app.json). */
const ANDROID_CHANNEL = 'default';

/**
 * Whether this phone may show notifications: `unsupported` without the
 * native module, in Expo Go or on a simulator (no push token there).
 */
export type PushPermission = 'granted' | 'denied' | 'undetermined' | 'unsupported';

interface PermissionState {
  permission: PushPermission;
  /** False once the system won't show its prompt again (only its settings can turn them on). */
  canAsk: boolean;
}

function supported() {
  const mod = loadNotifications();
  return mod && isPhysicalDevice() ? mod : null;
}

export async function pushPermission(): Promise<PermissionState> {
  const mod = supported();
  if (!mod) return { permission: 'unsupported', canAsk: false };
  try {
    const status = await mod.getPermissionsAsync();
    // iOS "provisional" (quiet delivery) counts as allowed.
    const provisional = status.ios?.status === mod.IosAuthorizationStatus.PROVISIONAL;
    if (status.granted || provisional) return { permission: 'granted', canAsk: false };
    if (status.status === 'undetermined' && status.canAskAgain) return { permission: 'undetermined', canAsk: true };
    return { permission: 'denied', canAsk: status.canAskAgain };
  } catch {
    return { permission: 'unsupported', canAsk: false };
  }
}

/** Shows the system's prompt (only while it can still show) and returns what the user chose. */
export async function askPushPermission(): Promise<PushPermission> {
  const mod = supported();
  if (!mod) return 'unsupported';
  const current = await pushPermission();
  if (current.permission !== 'undetermined' || !current.canAsk) return current.permission;
  try {
    await writeItem('pushPrompted', '1');
    await mod.requestPermissionsAsync({
      ios: { allowAlert: true, allowBadge: true, allowSound: true },
    });
  } catch {
    // The prompt failed to show: same as not deciding.
  }
  return (await pushPermission()).permission;
}

/** Whether the app may still ask on its own (once per device; Configuración can always ask). */
export function mayPromptForPush(): boolean {
  return readItem('pushPrompted') !== '1';
}

let handlerSet = false;

/** Pushes that arrive with the app open still show their banner and play their sound. */
export function configurePushHandling() {
  const mod = loadNotifications();
  if (!mod || handlerSet) return;
  handlerSet = true;
  try {
    mod.setNotificationHandler({
      handleNotification: () =>
        Promise.resolve({
          shouldShowBanner: true,
          shouldShowList: true,
          shouldPlaySound: true,
          shouldSetBadge: false,
        }),
    });
  } catch {
    handlerSet = false;
  }
}

/** Only one registration at a time (start, foreground and a new token can coincide). */
let registering: Promise<RegisterResult> | null = null;

/** How a registration went: `failed` carries the error (offline, no APNs/FCM, the API down). */
export type RegisterResult = { ok: true } | { ok: false; error: unknown };

/**
 * Tells the API where to send this user's pushes, when the system allows
 * them: cheap, so it runs on every start and return to the foreground (the
 * API keeps when it last saw the device). Never asks for the permission.
 */
export function registerPushDevice(run: GraphqlRunner, androidChannelName: string): Promise<RegisterResult> {
  registering ??= register(run, androidChannelName).finally(() => {
    registering = null;
  });
  return registering;
}

async function register(run: GraphqlRunner, androidChannelName: string): Promise<RegisterResult> {
  const mod = supported();
  const projectId = easProjectId();
  // Nothing to register (no native module or EAS project, no permission) isn't a failure.
  if (!mod || !projectId) return { ok: true };
  if ((await pushPermission()).permission !== 'granted') return { ok: true };
  try {
    if (process.env.EXPO_OS === 'android') {
      await mod.setNotificationChannelAsync(ANDROID_CHANNEL, {
        name: androidChannelName,
        importance: mod.AndroidImportance.HIGH,
      });
    }
    const { data: token } = await mod.getExpoPushTokenAsync({ projectId });
    const previous = readItem('pushToken');
    // Which phone it is (Ajustes → Desarrolladores on the web lists it); sent
    // on every registration, so a new name or app/OS version reaches the API.
    const { client, deviceName, model, osVersion, appVersion } = clientInfo();
    await run(REGISTER_MUTATION, {
      input: { token, platform: client, deviceName, model, osVersion, appVersion },
    });
    // A new token (reinstall, restore): the old one stops getting this user's pushes.
    if (previous && previous !== token) await run(UNREGISTER_MUTATION, { token: previous }).catch(() => undefined);
    await writeItem('pushToken', token);
    return { ok: true };
  } catch (error) {
    // Offline, no APNs/FCM yet, the API down: the next start tries again.
    if (__DEV__) console.warn('[push] could not register this device', error);
    return { ok: false, error };
  }
}

const UNREGISTER_TIMEOUT_MS = 4000;

/**
 * Signing out: the API stops sending this user's pushes to this phone.
 * Runs before the session's tokens are cleared; without them, or when the
 * API doesn't answer, it just forgets the token (sign-out never waits long
 * or fails because of it). `server: false` when the API already dropped
 * the user's devices (account deletion).
 */
export async function unregisterPushDevice(run: GraphqlRunner, { server = true } = {}): Promise<void> {
  const token = readItem('pushToken');
  // Forgotten first: a sign-out this call triggers (token refresh failing) finds nothing to do.
  if (token) await writeItem('pushToken', null);
  const mod = loadNotifications();
  if (mod) {
    // This user's notifications don't stay on the lock screen or the badge.
    void mod.dismissAllNotificationsAsync().catch(() => undefined);
    void mod.setBadgeCountAsync(0).catch(() => undefined);
  }
  if (!token || !server || !readItem('accessToken')) return;
  let timer: ReturnType<typeof setTimeout> | undefined;
  await Promise.race([
    run(UNREGISTER_MUTATION, { token }).catch(() => undefined),
    new Promise<void>((resolve) => {
      timer = setTimeout(resolve, UNREGISTER_TIMEOUT_MS);
    }),
  ]);
  clearTimeout(timer);
}
