import { dayKeyOf, isDayKey, type DayKey } from '@finnit/core/finance/dates';

import type { CookieWriter } from './cookies';

/**
 * Account deletion on the web: asking for it from Ajustes, the notice on
 * /login afterwards, and the "you got your account back" toast after a
 * sign-in that cancelled it.
 */

/** Must match the API's ACCOUNT_DELETION_GRACE_DAYS. */
export const ACCOUNT_DELETION_GRACE_DAYS = 30;

/** `/login?deleted=<day>`: the day the account will be erased. */
export const DELETED_PARAM = 'deleted';

/**
 * Set by a sign-in that cancelled a pending deletion; the app shell shows a
 * toast once and deletes it. Not httpOnly: only the browser reads it.
 */
export const ACCOUNT_RESTORED_COOKIE = 'finnit_account_restored';
const ACCOUNT_RESTORED_MAX_AGE_S = 5 * 60;

/** Where to send someone who just asked to delete their account. */
export function deletedLoginPath(deleteAfter: string): string {
  return `/login?${DELETED_PARAM}=${dayKeyOf(deleteAfter)}`;
}

/** The `?deleted=` day when it is a real day key, so no arbitrary text is shown. */
export function deletedDay(param: unknown): DayKey | null {
  return typeof param === 'string' && isDayKey(param) ? param : null;
}

/** After a sign-in: remember to tell them their account is back. */
export function markAccountRestored(
  cookies: CookieWriter,
  cancelled: boolean | null | undefined,
): void {
  if (!cancelled) return;
  cookies.set(ACCOUNT_RESTORED_COOKIE, '1', {
    httpOnly: false,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    path: '/',
    maxAge: ACCOUNT_RESTORED_MAX_AGE_S,
  });
}

/** Whether `document.cookie` carries the restored mark. */
export function hasAccountRestoredMark(cookieHeader: string): boolean {
  return cookieHeader
    .split(';')
    .some((part) => part.trim() === `${ACCOUNT_RESTORED_COOKIE}=1`);
}
