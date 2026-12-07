import type { Localizer } from '../i18n/translator';
import {
  dayKeyOf,
  daysBetween,
  isDayKey,
  relativeDayLabel,
  shortDate,
  timeOf,
  type DayKey,
} from '../finance/dates';
import type { Connection } from '../finance/types';

export type NotificationType =
  | 'budget'
  | 'debt_due'
  | 'recurring'
  | 'summary'
  | 'balance_mismatch'
  | 'uncategorized'
  | 'card_statement'
  | 'card_due'
  | 'card_unpaid'
  | 'movement_cancelled'
  | 'bank_sync'
  | 'import_ready'
  | 'support_request';
export type NotificationStatus = 'scheduled' | 'sent' | 'read' | 'dismissed';

export interface ApiNotification {
  id: string;
  type: NotificationType;
  title: string;
  message: string;
  status: NotificationStatus;
  relatedEntityId: string | null;
  relatedEntityType: string | null;
  createdAt: string;
}

export const NOTIFICATION_FIELDS =
  'id type title message status relatedEntityId relatedEntityType createdAt';

/** The bell's panel and the page show this many at a time. */
export const LATEST_COUNT = 10;
export const PAGE_SIZE = 20;

export type NotificationFilter = 'all' | 'unread';

export function parseNotificationFilter(value: unknown): NotificationFilter {
  return value === 'unread' ? 'unread' : 'all';
}

/** One page; `unread: true` lists only those not read yet. */
export const NOTIFICATIONS_QUERY = `query Notifications($first: Int!, $after: String, $unread: Boolean) {
  notifications(first: $first, after: $after, unread: $unread) {
    totalCount
    edges { node { ${NOTIFICATION_FIELDS} } }
    pageInfo { endCursor hasNextPage }
  }
}`;

export const MARK_READ_MUTATION = `mutation MarkNotificationAsRead($id: String!) { markNotificationAsRead(id: $id) }`;

export const MARK_ALL_READ_MUTATION = `mutation MarkAllNotificationsAsRead { markAllNotificationsAsRead }`;

export function isUnread(status: NotificationStatus): boolean {
  return status === 'scheduled' || status === 'sent';
}

/**
 * Where a notification takes you, when it's about something with a screen:
 * a recurring payment's reminder opens its day in /payments, budgets and
 * debts their planning screens, a balance that doesn't match the bank its
 * account, movements left to review (uncategorized, possible transfers)
 * "Por clasificar" across every month, a credit card's reminders its
 * account at that cycle, a bank's update the accounts, a file read from
 * the app's offline queue its review, a new support request (admins only)
 * the admin panel's list with it open. Summaries have nowhere to go.
 */
export function notificationHref(
  n: Pick<ApiNotification, 'type' | 'relatedEntityId' | 'relatedEntityType'>,
): string | null {
  switch (n.type) {
    case 'recurring': {
      // relatedEntityId of a reminder is "<expense id>:<due day>".
      const day = n.relatedEntityId?.split(':')[1];
      return isDayKey(day) ? `/payments?date=${day}` : '/payments';
    }
    case 'budget':
      return '/planning/budgets';
    case 'debt_due': {
      // A personal loan's reminder: "<debt id>:<due day>:<before|today>".
      const debt =
        n.relatedEntityType === 'debt' ? n.relatedEntityId?.split(':')[0] : null;
      return debt
        ? `/planning/debts/${encodeURIComponent(debt)}`
        : '/planning/debts';
    }
    case 'balance_mismatch': {
      // relatedEntityId is "<account id>:<day>".
      const account = n.relatedEntityId?.split(':')[0];
      return account
        ? `/accounts?account=${encodeURIComponent(account)}`
        : '/accounts';
    }
    case 'uncategorized':
      return '/history?review=1&month=all';
    case 'bank_sync':
      // How a bank's last update went: its accounts show when they synced.
      return '/accounts';
    case 'import_ready': {
      // A file uploaded from the app's offline queue was read: its review.
      const id = n.relatedEntityId ? encodeURIComponent(n.relatedEntityId) : null;
      if (!id) return null;
      if (n.relatedEntityType === 'statement') return `/statements/${id}`;
      // Receipts and screenshots are reviewed in "Nuevo movimiento" (the app's).
      if (n.relatedEntityType === 'receipt') return `/new-entry?receipt=${id}`;
      if (n.relatedEntityType === 'screenshot') return `/new-entry?screenshot=${id}`;
      return null;
    }
    case 'support_request':
      // Admins only: the panel's list, with that request open.
      return n.relatedEntityId
        ? `/admin/support?request=${encodeURIComponent(n.relatedEntityId)}`
        : '/admin/support';
    case 'card_statement':
    case 'card_due':
    case 'card_unpaid': {
      // relatedEntityId is "<account id>:<cut-off day>:<kind>".
      const [account, cut] = n.relatedEntityId?.split(':') ?? [];
      if (!account) return '/accounts';
      const base = `/accounts/${encodeURIComponent(account)}`;
      return isDayKey(cut) ? `${base}?period=${cut}` : base;
    }
    default:
      return null;
  }
}

export interface NotificationItem {
  id: string;
  type: NotificationType;
  title: string;
  message: string;
  unread: boolean;
  /** "Hoy · 09:15", "Hace 3 días", "12 oct" */
  when: string;
  href: string | null;
}

/** Older than this shows the date instead of "Hace N días". */
const RELATIVE_DAYS = 6;

export function notificationWhen(
  createdAt: string,
  today: DayKey,
  { locale }: Pick<Localizer, 'locale'>,
): string {
  const day = dayKeyOf(createdAt);
  const age = daysBetween(day, today);
  if (age < 0 || age > RELATIVE_DAYS) return shortDate(day, locale);
  const relative = relativeDayLabel(day, today, locale);
  const time = timeOf(createdAt);
  return age <= 1 && time ? `${relative} · ${time}` : relative;
}

export function toNotificationItem(
  n: ApiNotification,
  today: DayKey,
  l: Pick<Localizer, 'locale'>,
): NotificationItem {
  return {
    id: n.id,
    type: n.type,
    title: n.title,
    message: n.message,
    unread: isUnread(n.status),
    when: notificationWhen(n.createdAt, today, l),
    href: notificationHref(n),
  };
}

export interface NotificationPage {
  items: NotificationItem[];
  totalCount: number;
  endCursor: string | null;
  hasNextPage: boolean;
}

export function toNotificationPage(
  connection: Connection<ApiNotification>,
  today: DayKey,
  l: Pick<Localizer, 'locale'>,
): NotificationPage {
  return {
    items: connection.edges.map((e) => toNotificationItem(e.node, today, l)),
    totalCount: connection.totalCount,
    endCursor: connection.pageInfo.endCursor,
    hasNextPage: connection.pageInfo.hasNextPage,
  };
}

/** The item after marking it read (the list updates without refetching). */
export function markedRead<T extends { id: string; unread: boolean }>(
  items: ReadonlyArray<T>,
  id: string | 'all',
): T[] {
  return items.map((item) =>
    id === 'all' || item.id === id ? { ...item, unread: false } : item,
  );
}
