import type { Expo } from 'expo-server-sdk';

/** Injection token of the Expo push client (mocked in tests). */
export const PUSH_CLIENT = Symbol('PUSH_CLIENT');

/** The part of Expo's SDK the push module uses. */
export type PushClient = Pick<
  Expo,
  | 'chunkPushNotifications'
  | 'sendPushNotificationsAsync'
  | 'chunkPushNotificationReceiptIds'
  | 'getPushNotificationReceiptsAsync'
> & {
  /** Expo.isExpoPushToken */
  isExpoPushToken(token: string): boolean;
};

/**
 * Expo's client; with `EXPO_ACCESS_TOKEN` when the project requires it.
 *
 * expo-server-sdk is an ES module: it is required here, only when Nest
 * builds the provider (Node 22 loads ES modules through `require`), so
 * Jest, which can't parse it, never loads it.
 */
export function createPushClient(): PushClient {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const sdk = require('expo-server-sdk') as typeof import('expo-server-sdk');
  const accessToken = process.env.EXPO_ACCESS_TOKEN;
  const client = new sdk.Expo(accessToken ? { accessToken } : {});
  return {
    chunkPushNotifications: (messages) =>
      client.chunkPushNotifications(messages),
    sendPushNotificationsAsync: (messages) =>
      client.sendPushNotificationsAsync(messages),
    chunkPushNotificationReceiptIds: (ids) =>
      client.chunkPushNotificationReceiptIds(ids),
    getPushNotificationReceiptsAsync: (ids) =>
      client.getPushNotificationReceiptsAsync(ids),
    isExpoPushToken: (token) => sdk.Expo.isExpoPushToken(token),
  };
}
