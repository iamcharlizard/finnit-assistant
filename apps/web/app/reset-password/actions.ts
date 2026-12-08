'use server';

import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';

import {
  resetErrorOf,
  resetTokenOf,
  validateResetPasswordForm,
  type ResetPasswordError,
} from '@finnit/core/account/password-reset';

import {
  ApiRequestError,
  ApiUnavailableError,
  apiResetPassword,
} from '@/lib/api/finnit-api';
import { clearSession } from '@/lib/auth/cookies';
import { PASSWORD_CHANGED_PARAM } from '@/lib/auth/password-reset';

export type ResetPasswordState = { error?: ResetPasswordError };

/**
 * Sets the new password with the emailed token. Every session ends (this
 * browser's too), so it goes to /login with a notice.
 */
export async function resetPassword(
  _previous: ResetPasswordState,
  formData: FormData,
): Promise<ResetPasswordState> {
  const token = resetTokenOf(formData.get('token'));
  if (!token) return { error: 'missingToken' };
  const form = {
    next: String(formData.get('password') ?? ''),
    confirm: String(formData.get('confirm') ?? ''),
  };
  const invalid = validateResetPasswordForm(form);
  if (invalid) return { error: invalid.error };

  try {
    await apiResetPassword(token, form.next);
  } catch (error) {
    if (error instanceof ApiUnavailableError) return { error: 'unavailable' };
    if (error instanceof ApiRequestError) {
      return { error: resetErrorOf(error.code, error.reason) };
    }
    return { error: 'failed' };
  }

  clearSession(await cookies());
  redirect(`/login?${PASSWORD_CHANGED_PARAM}=1`);
}
