import { requireOptionalNativeModule } from 'expo';
import Constants, { ExecutionEnvironment } from 'expo-constants';

export type NotificationsModule = typeof import('expo-notifications');
type DeviceModule = typeof import('expo-device');

let notifications: NotificationsModule | null | undefined;
let device: DeviceModule | null | undefined;

/**
 * expo-notifications, loaded lazily: only in builds that include its native
 * code (one made before it was added has none, and importing it there
 * throws) and never in Expo Go (no remote notifications there).
 */
export function loadNotifications(): NotificationsModule | null {
  if (notifications !== undefined) return notifications;
  notifications = null;
  if (process.env.EXPO_OS !== 'ios' && process.env.EXPO_OS !== 'android') return notifications;
  if (Constants.executionEnvironment === ExecutionEnvironment.StoreClient) return notifications;
  try {
    if (
      requireOptionalNativeModule('ExpoPushTokenManager') &&
      requireOptionalNativeModule('ExpoNotificationPermissionsModule')
    ) {
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      notifications = require('expo-notifications') as NotificationsModule;
    }
  } catch {
    notifications = null;
  }
  return notifications;
}

/** expo-device, loaded lazily (a build without its native code has none). */
export function loadDevice(): DeviceModule | null {
  if (device === undefined) {
    device = null;
    try {
      if (requireOptionalNativeModule('ExpoDevice')) {
        // eslint-disable-next-line @typescript-eslint/no-require-imports
        device = require('expo-device') as DeviceModule;
      }
    } catch {
      device = null;
    }
  }
  return device;
}

/** A real phone (simulators and emulators get no push token). False when unknown. */
export function isPhysicalDevice(): boolean {
  return loadDevice()?.isDevice ?? false;
}

/** The EAS project the push token belongs to (the API sends through Expo's service with it). */
export function easProjectId(): string | undefined {
  const extra = Constants.expoConfig?.extra as { eas?: { projectId?: string } } | undefined;
  return extra?.eas?.projectId ?? Constants.easConfig?.projectId;
}
