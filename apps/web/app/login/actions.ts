'use server';

import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';

import {
  ApiRequestError,
  ApiUnavailableError,
  TOO_MANY_REQUESTS,
  apiRequestAccountDeletion,
  apiSignIn,
  apiSignOut,
  type SignInResult,
} from '@/lib/api/finnit-api';
import {
  deletedLoginPath,
  markAccountRestored,
} from '@/lib/auth/account-deletion';
import { ACCESS_COOKIE, clearSession, writeSession } from '@/lib/auth/cookies';
import { safeNextPath } from '@/lib/auth/redirect';

/** Why sign-in failed; the form shows `login.errors.<error>`. */
export type SignInError =
  | 'missingFields'
  | 'unavailable'
  | 'failed'
  | 'invalidCredentials'
  | 'tooManyAttempts';

export type SignInState = { error?: SignInError; email?: string };

export async function signIn(
  _previous: SignInState,
  formData: FormData,
): Promise<SignInState> {
  const email = String(formData.get('email') ?? '').trim();
  const password = String(formData.get('password') ?? '');
  const remember = formData.get('remember') === 'on';

  if (!email || !password) {
    return { error: 'missingFields', email };
  }

  let session: SignInResult | null;
  try {
    session = await apiSignIn(email, password);
  } catch (error) {
    if (error instanceof ApiRequestError && error.code === TOO_MANY_REQUESTS) {
      return { error: 'tooManyAttempts', email };
    }
    return {
      error: error instanceof ApiUnavailableError ? 'unavailable' : 'failed',
      email,
    };
  }
  // Same message for unknown email and wrong password (no account probing).
  if (!session) {
    return { error: 'invalidCredentials', email };
  }

  const store = await cookies();
  writeSession(store, session, remember);
  markAccountRestored(store, session.accountDeletionCancelled);
  redirect(safeNextPath(formData.get('next')));
}

export async function signOut(): Promise<void> {
  const store = await cookies();
  // The API ends this session first (best effort: offline or slow, the
  // cookies go anyway).
  const accessToken = store.get(ACCESS_COOKIE)?.value;
  if (accessToken) await apiSignOut(accessToken);
  clearSession(store);
  redirect('/login');
}

export type DeleteAccountResult = { error: 'failed' };

/**
 * "Eliminar mi cuenta": the API schedules the deletion (30 days) and ends
 * every session; this browser's
 * cookies go too (like signing out) and /login says when it will happen.
 * Signing in before then cancels it.
 */
export async function deleteAccount(): Promise<DeleteAccountResult> {
  const store = await cookies();
  const accessToken = store.get(ACCESS_COOKIE)?.value;
  if (!accessToken) redirect('/login');
  const deletion = await apiRequestAccountDeletion(accessToken).catch(
    () => null,
  );
  if (!deletion) return { error: 'failed' };
  clearSession(store);
  redirect(deletedLoginPath(deletion.deleteAfter));
}
