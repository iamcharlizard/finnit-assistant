import { NotificationType } from '@finnit/database';
import { DEFAULT_TIME_ZONE } from '../../common/utils/local-date.util';

/** The switches a user turns push on or off with, one per group. */
export type PushGroup =
  | 'cards'
  | 'payments'
  | 'banks'
  | 'movements'
  | 'support';

export const PUSH_GROUPS: readonly PushGroup[] = [
  'cards',
  'payments',
  'banks',
  'movements',
  'support',
];

/** The User column holding each group's switch. */
export const PUSH_GROUP_FIELD = {
  cards: 'pushCards',
  payments: 'pushPayments',
  banks: 'pushBanks',
  movements: 'pushMovements',
  support: 'pushSupport',
} as const satisfies Record<PushGroup, string>;

const GROUP_OF: Partial<Record<NotificationType, PushGroup>> = {
  [NotificationType.card_statement]: 'cards',
  [NotificationType.card_due]: 'cards',
  [NotificationType.card_unpaid]: 'cards',
  [NotificationType.debt_due]: 'payments',
  [NotificationType.recurring]: 'payments',
  [NotificationType.budget]: 'payments',
  [NotificationType.bank_sync]: 'banks',
  [NotificationType.balance_mismatch]: 'banks',
  [NotificationType.movement_cancelled]: 'banks',
  [NotificationType.uncategorized]: 'movements',
  [NotificationType.import_ready]: 'movements',
  [NotificationType.summary]: 'movements',
  // Only admins get these (a new message from /support): their own switch.
  [NotificationType.support_request]: 'support',
};

/** The push group a notification type belongs to; new types fall in movements. */
export function pushGroupOf(type: string): PushGroup {
  return GROUP_OF[type as NotificationType] ?? 'movements';
}

/** Push goes out from 09:00 and stops at 22:00 (Mexico City). */
export const QUIET_FROM_HOUR = 22;
export const QUIET_UNTIL_HOUR = 9;

/** The hour (0-23) `now` is in a time zone. */
export function localHour(now: Date, timeZone = DEFAULT_TIME_ZONE): number {
  const hour = new Intl.DateTimeFormat('en-US', {
    timeZone,
    hour: 'numeric',
    hourCycle: 'h23',
  }).format(now);
  return Number(hour) % 24;
}

/**
 * Between 22:00 and 09:00 in Mexico City nothing is pushed: what is created
 * meanwhile goes out at 09:00.
 */
export function isQuietHour(now: Date, timeZone = DEFAULT_TIME_ZONE): boolean {
  const hour = localHour(now, timeZone);
  return hour >= QUIET_FROM_HOUR || hour < QUIET_UNTIL_HOUR;
}
