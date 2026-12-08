'use server';

import {
  validateForgotEmail,
  type ForgotPasswordError,
} from '@finnit/core/account/password-reset';

import {
  ApiRequestError,
  ApiUnavailableError,
  TOO_MANY_REQUESTS,
  apiRequestPasswordReset,
} from '@/lib/api/finnit-api';

export type ForgotPasswordState = {
  email?: string;
  sent?: boolean;
  error?: ForgotPasswordError;
};

/** Asks for a reset link. The answer never says whether the email exists. */
export async function requestPasswordReset(
  _previous: ForgotPasswordState,
  formData: FormData,
): Promise<ForgotPasswordState> {
  const email = String(formData.get('email') ?? '').trim();
  const invalid = validateForgotEmail(email);
  if (invalid) return { email, error: invalid };
  try {
    await apiRequestPasswordReset(email);
  } catch (error) {
    if (error instanceof ApiRequestError && error.code === TOO_MANY_REQUESTS) {
      return { email, error: 'tooManyAttempts' };
    }
    return {
      email,
      error: error instanceof ApiUnavailableError ? 'unavailable' : 'failed',
    };
  }
  return { email, sent: true };
}
