/**
 * Ajustes → Cuenta: the ways to sign in. A user may have a password, Google
 * and Apple at the same time; any of them gets in. GraphQL documents, the
 * password form and the API's refusal reasons as message keys.
 */
import { GraphqlRequestError, type GqlRunner } from '../graphql/request';

/** The API's limits (`MIN_PASSWORD_LENGTH` in `common/utils/password.util.ts`). */
export const PASSWORD_MIN_LENGTH = 10;
export const PASSWORD_MAX_LENGTH = 128;

/** What the account can sign in with (fields of `User`). */
export interface SignInMethods {
  hasPassword: boolean;
  hasGoogle: boolean;
  hasApple: boolean;
}

const METHODS_FIELDS = 'id hasPassword hasGoogle hasApple';

export const SET_PASSWORD_MUTATION = `mutation SetPassword($input: SetPasswordInput!) {
  setPassword(input: $input) { ${METHODS_FIELDS} }
}`;

export const LINK_GOOGLE_MUTATION = `mutation LinkGoogle($input: SignInWithGoogleInput!) {
  linkGoogle(input: $input) { ${METHODS_FIELDS} }
}`;

export const UNLINK_GOOGLE_MUTATION = `mutation UnlinkGoogle {
  unlinkGoogle { ${METHODS_FIELDS} }
}`;

/**
 * Why the API refused (`extensions.reason`, code VALIDATION_ERROR). The text
 * is `settings.account.signIn.errors.<reason>`.
 */
export const SIGN_IN_METHOD_REASONS = [
  'currentPasswordRequired',
  'currentPasswordInvalid',
  'passwordTooShort',
  'passwordTooLong',
  'googleLinkedElsewhere',
  'googleUnverified',
  'onlyWay',
] as const;
export type SignInMethodReason = (typeof SIGN_IN_METHOD_REASONS)[number];

export function isSignInMethodReason(
  value: unknown,
): value is SignInMethodReason {
  return (
    typeof value === 'string' &&
    (SIGN_IN_METHOD_REASONS as readonly string[]).includes(value)
  );
}

/** Message key for a failed sign-in method change (`settings.account.signIn.errors.*`). */
export function signInMethodErrorKey(
  error: unknown,
): `settings.account.signIn.errors.${SignInMethodReason | 'tooManyAttempts' | 'failed'}` {
  if (!(error instanceof GraphqlRequestError)) {
    return 'settings.account.signIn.errors.failed';
  }
  // Too many wrong current passwords: the API waits 15 minutes.
  if (error.code === 'TOO_MANY_REQUESTS') {
    return 'settings.account.signIn.errors.tooManyAttempts';
  }
  return `settings.account.signIn.errors.${isSignInMethodReason(error.reason) ? error.reason : 'failed'}`;
}

// --- Password form -------------------------------------------------------------

export interface PasswordForm {
  /** Only asked when the account already has a password. */
  current: string;
  next: string;
  confirm: string;
}

export const EMPTY_PASSWORD_FORM: PasswordForm = {
  current: '',
  next: '',
  confirm: '',
};

export type PasswordFormField = keyof PasswordForm;
export type PasswordFormError =
  | 'currentPasswordRequired'
  | 'passwordTooShort'
  | 'passwordTooLong'
  | 'passwordMismatch';

/**
 * The first problem of the form, or null when it can be sent. The text is
 * `settings.account.signIn.errors.<error>`.
 */
export function validatePasswordForm(
  form: PasswordForm,
  hasPassword: boolean,
): { field: PasswordFormField; error: PasswordFormError } | null {
  if (hasPassword && !form.current) {
    return { field: 'current', error: 'currentPasswordRequired' };
  }
  if (form.next.length < PASSWORD_MIN_LENGTH) {
    return { field: 'next', error: 'passwordTooShort' };
  }
  if (form.next.length > PASSWORD_MAX_LENGTH) {
    return { field: 'next', error: 'passwordTooLong' };
  }
  if (form.confirm !== form.next) {
    return { field: 'confirm', error: 'passwordMismatch' };
  }
  return null;
}

// --- Runners -------------------------------------------------------------------

/** Creates the password (no current one) or changes it. Sessions stay open. */
export async function setPassword(
  run: GqlRunner,
  form: PasswordForm,
  hasPassword: boolean,
): Promise<SignInMethods> {
  const data = await run<{ setPassword: SignInMethods }>(
    SET_PASSWORD_MUTATION,
    {
      input: {
        ...(hasPassword && { currentPassword: form.current }),
        newPassword: form.next,
      },
    },
  );
  return data.setPassword;
}

/** Links a Google account (any email) to the signed-in user. */
export async function linkGoogle(
  run: GqlRunner,
  input: { idToken: string; nonce?: string },
): Promise<SignInMethods> {
  const data = await run<{ linkGoogle: SignInMethods }>(LINK_GOOGLE_MUTATION, {
    input,
  });
  return data.linkGoogle;
}

/** Unlinks Google; refused (`onlyWay`) when it is the only way in. */
export async function unlinkGoogle(run: GqlRunner): Promise<SignInMethods> {
  const data = await run<{ unlinkGoogle: SignInMethods }>(
    UNLINK_GOOGLE_MUTATION,
  );
  return data.unlinkGoogle;
}
