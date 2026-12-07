import type { Locale } from '@finnit/core/i18n/locales';
import type { Translate } from '@finnit/core/i18n/translator';
import { dayKeyOf, fullDate } from '@finnit/core/finance/dates';

/** Admin panel, users: GraphQL documents, types and pure helpers. */

export type UserRole = 'admin' | 'user';
export type UserStatus = 'active' | 'disabled';
/** The status filter: the API's statuses plus "deletion pending". */
export type UserStatusFilter = UserStatus | 'pendingDeletion';

export interface AdminUser {
  id: string;
  name: string;
  email: string;
  role: UserRole;
  isMaster: boolean;
  status: UserStatus;
  hasPassword: boolean;
  hasGoogle: boolean;
  lastLoginAt: string | null;
  /** They asked to delete their account; erased at `deleteAfter` unless cancelled. */
  deletionRequestedAt: string | null;
  deleteAfter: string | null;
  invitedByName: string | null;
  /** The user's own advisor limits; null: the global default, 0: blocked. */
  advisorDailyMessages: number | null;
  advisorMonthlyMessages: number | null;
  /** Feature flags that list this user (Funciones). */
  featureFlags: string[];
  createdAt: string;
}

export interface AdminUsersPage {
  adminUsers: {
    totalCount: number;
    edges: { node: AdminUser }[];
    pageInfo: { endCursor: string | null; hasNextPage: boolean };
  };
}

/** Must match the API's MIN_PASSWORD_LENGTH. */
export const MIN_PASSWORD_LENGTH = 10;
export const USERS_PAGE_SIZE = 25;

const USER_FIELDS =
  'id name email role isMaster status hasPassword hasGoogle lastLoginAt deletionRequestedAt deleteAfter invitedByName advisorDailyMessages advisorMonthlyMessages featureFlags createdAt';

export const ADMIN_USERS_QUERY = `query AdminUsers($first: Int, $after: String, $search: String, $status: UserStatus, $role: UserRole, $pendingDeletion: Boolean) {
  adminUsers(first: $first, after: $after, search: $search, status: $status, role: $role, pendingDeletion: $pendingDeletion) {
    totalCount
    edges { node { ${USER_FIELDS} } }
    pageInfo { endCursor hasNextPage }
  }
}`;

export const CREATE_USER_MUTATION = `mutation CreateUser($input: CreateUserInput!) { createUser(input: $input) { ${USER_FIELDS} } }`;

export const SET_USER_PASSWORD_MUTATION = `mutation SetUserPassword($id: ID!, $input: SetUserPasswordInput!) { setUserPassword(id: $id, input: $input) { ${USER_FIELDS} } }`;

/** Mutations that take only the user id, by the action that runs them. */
export const USER_ACTION_MUTATIONS = {
  removePassword: `mutation RemoveUserPassword($id: ID!) { result: removeUserPassword(id: $id) { ${USER_FIELDS} } }`,
  unlinkGoogle: `mutation UnlinkUserGoogle($id: ID!) { result: unlinkUserGoogle(id: $id) { ${USER_FIELDS} } }`,
  disable: `mutation DisableUser($id: ID!) { result: disableUser(id: $id) { ${USER_FIELDS} } }`,
  enable: `mutation EnableUser($id: ID!) { result: enableUser(id: $id) { ${USER_FIELDS} } }`,
  makeAdmin: `mutation MakeAdmin($id: ID!) { result: updateUser(id: $id, input: { role: admin }) { ${USER_FIELDS} } }`,
  removeAdmin: `mutation RemoveAdmin($id: ID!) { result: updateUser(id: $id, input: { role: user }) { ${USER_FIELDS} } }`,
  cancelDeletion: `mutation CancelAccountDeletion($id: ID!) { result: cancelAccountDeletion(id: $id) { ${USER_FIELDS} } }`,
} as const;

export const SET_ADVISOR_QUOTA_MUTATION = `mutation SetAdvisorQuota($userId: ID!, $daily: Int, $monthly: Int) {
  setAdvisorQuota(userId: $userId, daily: $daily, monthly: $monthly) { ${USER_FIELDS} }
}`;

export type UserAction =
  | keyof typeof USER_ACTION_MUTATIONS
  | 'setPassword'
  | 'advisorQuota';

export function roleLabel(
  user: Pick<AdminUser, 'role' | 'isMaster'>,
  t: Translate,
): string {
  return t(`admin.users.roles.${user.isMaster ? 'master' : user.role}`);
}

/** Which row actions the signed-in admin may use on `target` (the API enforces the same rules). */
export function availableActions(
  target: AdminUser,
  me: { id: string; isMaster: boolean },
): UserAction[] {
  // Only the master changes the master's account.
  if (target.isMaster && target.id !== me.id) return [];
  const actions: UserAction[] = ['setPassword'];
  // Admins only run the panel: the advisor is for users.
  if (target.role === 'user') actions.push('advisorQuota');
  if (target.hasGoogle && target.hasPassword) actions.push('removePassword');
  if (target.hasGoogle) actions.push('unlinkGoogle');
  if (me.isMaster && !target.isMaster) {
    actions.push(target.role === 'admin' ? 'removeAdmin' : 'makeAdmin');
  }
  if (!target.isMaster && target.id !== me.id) {
    actions.push(target.status === 'active' ? 'disable' : 'enable');
  }
  if (target.deleteAfter) actions.push('cancelDeletion');
  return actions;
}

/** The list's API arguments for the status filter. */
export function statusFilterArgs(filter: UserStatusFilter | undefined): {
  status: UserStatus | null;
  pendingDeletion: boolean | null;
} {
  if (filter === 'pendingDeletion')
    return { status: null, pendingDeletion: true };
  return { status: filter ?? null, pendingDeletion: null };
}

/** "Borrado pendiente · 2 de enero de 2027" (Mexico City day), or null. */
export function pendingDeletionLabel(
  user: Pick<AdminUser, 'deleteAfter'>,
  { locale, t }: { locale: Locale; t: Translate },
): string | null {
  if (!user.deleteAfter) return null;
  return t('admin.users.pendingDeletion', {
    date: fullDate(dayKeyOf(user.deleteAfter), locale),
  });
}

const PASSWORD_SETS = [
  'ABCDEFGHJKLMNPQRSTUVWXYZ',
  'abcdefghijkmnopqrstuvwxyz',
  '23456789',
  '!@#$%*-_+=?',
];

/** Unbiased random index below `max` (rejection sampling). */
function randomIndex(max: number): number {
  const limit = Math.floor(0x1_0000_0000 / max) * max;
  const buffer = new Uint32Array(1);
  do crypto.getRandomValues(buffer);
  while (buffer[0]! >= limit);
  return buffer[0]! % max;
}

/**
 * A strong random password: 16 characters with upper and lower case,
 * digits and symbols, without look-alikes (O/0, l/1) so it can be dictated.
 */
export function generatePassword(length = 16): string {
  const all = PASSWORD_SETS.join('');
  const chars = PASSWORD_SETS.map((set) => set[randomIndex(set.length)]!);
  while (chars.length < length) chars.push(all[randomIndex(all.length)]!);
  for (let i = chars.length - 1; i > 0; i--) {
    const j = randomIndex(i + 1);
    [chars[i], chars[j]] = [chars[j]!, chars[i]!];
  }
  return chars.join('');
}

const pad = (n: number) => String(n).padStart(2, '0');

/**
 * dd/mm/yyyy (Spanish) or mm/dd/yyyy (English) in local time, without Intl
 * (same output on every runtime).
 */
export function formatDate(iso: string, locale: Locale): string {
  const date = new Date(iso);
  const day = pad(date.getDate());
  const month = pad(date.getMonth() + 1);
  return locale === 'en'
    ? `${month}/${day}/${date.getFullYear()}`
    : `${day}/${month}/${date.getFullYear()}`;
}

/** "Hace 5 min", "Ayer", … and the date after a week. */
export function formatLastSignIn(
  iso: string | null,
  { locale, t }: { locale: Locale; t: Translate },
  now = Date.now(),
): string {
  if (!iso) return t('admin.users.lastSignIn.never');
  const minutes = Math.floor((now - new Date(iso).getTime()) / 60_000);
  if (minutes < 1) return t('admin.users.lastSignIn.justNow');
  if (minutes < 60) {
    return t('admin.users.lastSignIn.minutes', { count: String(minutes) });
  }
  const hours = Math.floor(minutes / 60);
  if (hours < 24) {
    return t('admin.users.lastSignIn.hours', { count: String(hours) });
  }
  const days = Math.floor(hours / 24);
  if (days === 1) return t('admin.users.lastSignIn.yesterday');
  if (days < 7)
    return t('admin.users.lastSignIn.days', { count: String(days) });
  return formatDate(iso, locale);
}
