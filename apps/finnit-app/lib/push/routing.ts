import type { Href } from 'expo-router';

import { notificationHref, type NotificationType } from '@finnit/core/notifications/view';

import { appHref } from '@/lib/nav/app-href';

/** A test push (`sendTestPush`, `POST /v1/push/test`): it only opens the app. */
export const TEST_PUSH = 'test';

/** What the API puts in every push's `data`. */
export interface PushData {
  notificationId: string | null;
  type: NotificationType | typeof TEST_PUSH | null;
  relatedEntityId: string | null;
  relatedEntityType: string | null;
}

const text = (value: unknown) => (typeof value === 'string' && value ? value : null);

export function pushData(data: unknown): PushData {
  const raw = (data && typeof data === 'object' ? data : {}) as Record<string, unknown>;
  return {
    notificationId: text(raw.notificationId),
    type: text(raw.type) as PushData['type'],
    relatedEntityId: text(raw.relatedEntityId),
    relatedEntityType: text(raw.relatedEntityType),
  };
}

/**
 * Where tapping a push goes: the same screen as tapping that notification
 * in Notificaciones (core's `notificationHref`, mapped to the app's routes);
 * the list itself when the notification has nowhere to go. A test push goes
 * nowhere (null): it just opens the app.
 */
export function pushHref(data: PushData): Href | null {
  if (data.type === TEST_PUSH) return null;
  const href = data.type
    ? notificationHref({
        type: data.type,
        relatedEntityId: data.relatedEntityId,
        relatedEntityType: data.relatedEntityType,
      })
    : null;
  return href ? appHref(href) : '/notifications';
}

/** Which open lists a push that arrives in the foreground makes stale. */
export function pushEffects(type: PushData['type']): { transactions: boolean; widget: boolean } {
  switch (type) {
    // Movements came in, changed or were read from a file.
    case 'bank_sync':
    case 'balance_mismatch':
    case 'movement_cancelled':
    case 'uncategorized':
    case 'import_ready':
      return { transactions: true, widget: type === 'bank_sync' };
    // Payments due: the home screen widget lists them.
    case 'recurring':
    case 'debt_due':
    case 'card_due':
    case 'card_unpaid':
    case 'card_statement':
      return { transactions: false, widget: true };
    default:
      return { transactions: false, widget: false };
  }
}
