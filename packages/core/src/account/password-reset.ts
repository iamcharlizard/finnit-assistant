/**
 * "¿Olvidaste tu contraseña?": ask for an emailed link (requestPasswordReset,
 * the same answer whether the email exists or not), then choose a new
 * password with the link's token (resetPassword: ends every session). Used
 * by the web's /forgot-password and /reset-password and the app's login.
 */
import { GraphqlRequestError, type GqlRunner } from '../graphql/request';
import {
  PASSWORD_MAX_LENGTH,
  PASSWORD_MIN_LENGTH,
  validatePasswordForm,
} from './sign-in-methods';

export const REQUEST_PASSWORD_RESET_MUTATION = `mutation RequestPasswordReset($input: RequestPasswordResetInput!) {
  requestPasswordReset(input: $input)
}`;

export const RESET_PASSWORD_MUTATION = `mutation ResetPassword($input: ResetPasswordInput!) {
  resetPassword(input: $input)
}`;

/** How long the emailed link works (the API's PASSWORD_RESET_MINUTES). */
export const PASSWORD_RESET_LINK_MINUTES = 15;

/** Path of the page the email links to (`?token=`); the app opens it when installed. */
export const RESET_PASSWORD_PATH = '/reset-password';

// --- Asking for the link ---------------------------------------------------------

export type ForgotPasswordError =
  | 'invalidEmail'
  | 'tooManyAttempts'
  | 'unavailable'
  | 'failed';

/** A plausible email (the API checks it again). */
export function isEmailLike(value: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.trim());
}

/** The first problem of the email field, or null. Text: `login.forgot.errors.<error>`. */
export function validateForgotEmail(email: string): ForgotPasswordError | null {
  return isEmailLike(email) ? null : 'invalidEmail';
}

/** Emails a reset link if the account exists; answers the same either way. */
export async function requestPasswordReset(
  run: GqlRunner,
  email: string,
): Promise<void> {
  await run<{ requestPasswordReset: boolean }>(
    REQUEST_PASSWORD_RESET_MUTATION,
    { input: { email: email.trim() } },
  );
}

// --- Choosing the new password ---------------------------------------------------

export interface ResetPasswordForm {
  next: string;
  confirm: string;
}

export const EMPTY_RESET_PASSWORD_FORM: ResetPasswordForm = {
  next: '',
  confirm: '',
};

export type ResetPasswordField = keyof ResetPasswordForm;

export type ResetPasswordError =
  | 'missingToken'
  | 'linkInvalid'
  | 'passwordTooShort'
  | 'passwordTooLong'
  | 'passwordMismatch'
  | 'tooManyAttempts'
  | 'unavailable'
  | 'failed';

/** Errors that mean "ask for a new link" (the form can't be fixed). */
export function isLinkError(error: ResetPasswordError): boolean {
  return error === 'missingToken' || error === 'linkInvalid';
}

/** The token of a reset link's query (`?token=`), or null. */
export function resetTokenOf(value: unknown): string | null {
  const token = Array.isArray(value) ? value[0] : value;
  return typeof token === 'string' && token.trim() ? token.trim() : null;
}

/**
 * The first problem of the form, or null when it can be sent. The text is
 * `login.reset.errors.<error>`.
 */
export function validateResetPasswordForm(
  form: ResetPasswordForm,
): { field: ResetPasswordField; error: ResetPasswordError } | null {
  const problem = validatePasswordForm(
    { current: '', next: form.next, confirm: form.confirm },
    false,
  );
  if (!problem) return null;
  return {
    field: problem.field === 'confirm' ? 'confirm' : 'next',
    error:
      problem.error === 'currentPasswordRequired' ? 'failed' : problem.error,
  };
}

/** Sets the new password with the link's token. Every session ends. */
export async function resetPassword(
  run: GqlRunner,
  token: string,
  newPassword: string,
): Promise<void> {
  await run<{ resetPassword: boolean }>(RESET_PASSWORD_MUTATION, {
    input: { token, newPassword },
  });
}

/** Why a GraphQL request of this flow failed, as one of the form's errors. */
export function resetRequestError(error: unknown): ResetPasswordError {
  if (!(error instanceof GraphqlRequestError)) return 'failed';
  return resetErrorOf(error.code, error.reason);
}

/** The same, from the API's code and `extensions.reason` (the web's server action). */
export function resetErrorOf(
  code: string | undefined,
  reason: string | undefined,
): ResetPasswordError {
  if (code === 'TOO_MANY_REQUESTS') return 'tooManyAttempts';
  if (code === 'NETWORK_ERROR') return 'unavailable';
  if (reason === 'resetLinkInvalid') return 'linkInvalid';
  if (reason === 'passwordTooShort' || reason === 'passwordTooLong') {
    return reason;
  }
  // An API without reasons (older): any validation error is the link.
  if (code === 'VALIDATION_ERROR' || code === 'BAD_USER_INPUT') {
    return 'linkInvalid';
  }
  return 'failed';
}

export const RESET_PASSWORD_LIMITS = {
  min: PASSWORD_MIN_LENGTH,
  max: PASSWORD_MAX_LENGTH,
} as const;
