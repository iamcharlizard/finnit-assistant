import 'server-only';

import { headers as requestHeaders } from 'next/headers';

import {
  REQUEST_PASSWORD_RESET_MUTATION,
  RESET_PASSWORD_MUTATION,
} from '@finnit/core/account/password-reset';
import { LINK_GOOGLE_MUTATION } from '@finnit/core/account/sign-in-methods';

import type { SessionTokens } from '@/lib/auth/cookies';

/**
 * Server-side access to the Finnit API. Only Next's server (server
 * components, server actions, route handlers and the proxy) talks to the
 * API; the browser goes through /api/graphql, so tokens never reach it.
 */
export function apiUrl(): string {
  const url =
    process.env.FINNIT_API_URL ??
    (process.env.NODE_ENV === 'production'
      ? undefined
      : 'http://localhost:3000');
  if (!url) throw new Error('FINNIT_API_URL is not set');
  return url.replace(/\/$/, '');
}

export interface GraphqlError {
  message: string;
  /** `reason`: why the API refused, when it says (e.g. `onlyWay`). */
  extensions?: { code?: string; reason?: string };
}

export interface GraphqlResponse<T> {
  data?: T | null;
  errors?: GraphqlError[];
}

export class ApiUnavailableError extends Error {}

/** The visitor's IP as the hosting platform reports it (Vercel sets these). */
export function visitorIp(source: Headers): string | undefined {
  const forwarded = source.get('x-forwarded-for')?.split(',')[0]?.trim();
  return forwarded || source.get('x-real-ip')?.trim() || undefined;
}

/** Who is visiting: the proxy passes it (it runs outside next/headers). */
export interface Visitor {
  ip?: string;
  userAgent?: string;
}

/** The visitor as the proxy sees it (IP and browser). */
export function visitorOf(source: Headers): Visitor {
  return {
    ip: visitorIp(source),
    userAgent: source.get('user-agent')?.trim() || undefined,
  };
}

/** Header values stay printable ASCII and short. */
function headerValue(value: string): string {
  return value
    .replace(/[^\x20-\x7e]+/g, ' ')
    .trim()
    .slice(0, 400);
}

/**
 * Every API call comes from this server, so the API would rate-limit all
 * visitors as one and describe every session as this server. These headers
 * tell it the visitor's IP and browser; it trusts them only with the shared
 * FINNIT_BFF_SECRET. `x-finnit-client: web` always goes (it names the kind
 * of session). Outside a request (or without the secret) nothing else is added.
 */
export async function visitorHeaders(
  visitor?: Visitor,
): Promise<Record<string, string>> {
  const client = { 'x-finnit-client': 'web' };
  const secret = process.env.FINNIT_BFF_SECRET;
  if (!secret) return client;
  let found = visitor;
  if (!found) {
    try {
      found = visitorOf(await requestHeaders());
    } catch {
      // Not inside a request (build time, scripts): nothing to forward.
    }
  }
  const userAgent = found?.userAgent ? headerValue(found.userAgent) : '';
  if (!found?.ip && !userAgent) return client;
  return {
    ...client,
    ...(found?.ip ? { 'x-finnit-client-ip': found.ip } : {}),
    ...(userAgent ? { 'x-finnit-user-agent': userAgent } : {}),
    'x-finnit-bff-secret': secret,
  };
}

export async function apiGraphql<T>(
  query: string,
  variables: Record<string, unknown> = {},
  accessToken?: string,
  headers: Record<string, string> = {},
  visitor?: Visitor,
): Promise<GraphqlResponse<T>> {
  let response: Response;
  const forwarded = await visitorHeaders(visitor);
  try {
    response = await fetch(`${apiUrl()}/graphql`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        ...(accessToken && { authorization: `Bearer ${accessToken}` }),
        ...forwarded,
        ...headers,
      },
      body: JSON.stringify({ query, variables }),
      cache: 'no-store',
      signal: AbortSignal.timeout(15_000),
    });
  } catch {
    throw new ApiUnavailableError('The Finnit API is unreachable');
  }
  return (await response.json().catch(() => ({
    errors: [{ message: `HTTP ${response.status}` }],
  }))) as GraphqlResponse<T>;
}

export function isUnauthenticated(errors: GraphqlError[] | undefined): boolean {
  return Boolean(
    errors?.some(
      (e) =>
        e.extensions?.code === 'UNAUTHENTICATED' ||
        /unauthori[sz]ed/i.test(e.message),
    ),
  );
}

const AUTH_FIELDS =
  'accessToken refreshToken accountDeletionCancelled user { id name email role isMaster }';

/** What a sign-in returns: the tokens, the user and whether it cancelled a pending account deletion. */
export type SignInResult = SessionTokens & {
  user: AuthUser;
  accountDeletionCancelled?: boolean | null;
};

export type UserRole = 'admin' | 'user';

export interface AuthUser {
  id: string;
  name: string;
  email: string;
  role: UserRole;
  /** The master admin (created with the CLI); names the other admins. */
  isMaster: boolean;
  /** Preferred language ('es' | 'en'); null when unset or not supported by the API yet. */
  locale?: string | null;
  /** Profile photo (uploaded or Google's); null: initials. */
  avatar?: UserAvatar | null;
  /** The privacy PIN: set, and unlocked in this browser right now. */
  privacy?: { hasPin: boolean; unlocked: boolean };
  /** How the account can sign in; undefined when the API doesn't say yet. */
  hasPassword?: boolean;
  hasGoogle?: boolean;
  hasApple?: boolean;
}

export interface UserAvatar {
  source: 'uploaded' | 'google';
  /** Google only; an uploaded photo is GET /api/files/me/avatar. */
  url: string | null;
  version: string;
}

/** The API's answer when a client or account made too many attempts. */
export const TOO_MANY_REQUESTS = 'TOO_MANY_REQUESTS';

export function isRateLimited(errors: GraphqlError[] | undefined): boolean {
  return Boolean(errors?.some((e) => e.extensions?.code === TOO_MANY_REQUESTS));
}

/** null: wrong email or password. Throws ApiRequestError when rate-limited. */
export async function apiSignIn(
  email: string,
  password: string,
): Promise<SignInResult | null> {
  const result = await apiGraphql<{ signIn: SignInResult }>(
    `mutation SignIn($input: SignInInput!) { signIn(input: $input) { ${AUTH_FIELDS} } }`,
    { input: { email, password } },
  );
  if (isRateLimited(result.errors)) {
    throw new ApiRequestError('Too many attempts', TOO_MANY_REQUESTS);
  }
  return result.data?.signIn ?? null;
}

/** The API rejected a request; `code` is its GraphQL error code. */
export class ApiRequestError extends Error {
  constructor(
    message: string,
    readonly code?: string,
    /** The API's `extensions.reason`, when it gives one. */
    readonly reason?: string,
  ) {
    super(message);
    this.name = 'ApiRequestError';
  }
}

/**
 * Exchanges a Google ID token for a Finnit session. Only people an admin
 * already added get in (FORBIDDEN otherwise); throws ApiRequestError.
 */
export async function apiSignInWithGoogle(
  idToken: string,
  nonce: string,
): Promise<SignInResult> {
  const result = await apiGraphql<{ signInWithGoogle: SignInResult }>(
    `mutation SignInWithGoogle($input: SignInWithGoogleInput!) { signInWithGoogle(input: $input) { ${AUTH_FIELDS} } }`,
    { input: { idToken, nonce } },
  );
  if (result.data?.signInWithGoogle) return result.data.signInWithGoogle;
  const error = result.errors?.[0];
  throw new ApiRequestError(
    error?.message ?? 'Google sign-in failed',
    error?.extensions?.code,
  );
}

/**
 * Links a Google account to the signed-in user (Ajustes → Cuenta). Never
 * signs in nor changes the session. Throws ApiRequestError (with the API's
 * `reason`, e.g. `googleLinkedElsewhere`).
 */
export async function apiLinkGoogle(
  accessToken: string,
  idToken: string,
  nonce: string,
): Promise<void> {
  const result = await apiGraphql<{ linkGoogle: { id: string } }>(
    LINK_GOOGLE_MUTATION,
    { input: { idToken, nonce } },
    accessToken,
  );
  if (result.data?.linkGoogle) return;
  const error = result.errors?.[0];
  throw new ApiRequestError(
    error?.message ?? 'Linking Google failed',
    error?.extensions?.code,
    error?.extensions?.reason,
  );
}

/** `visitor`: the visitor's IP and browser, since the proxy runs outside next/headers. */
export async function apiRefresh(
  refreshToken: string,
  visitor?: Visitor,
): Promise<SessionTokens | null> {
  const result = await apiGraphql<{ refreshToken: SessionTokens }>(
    `mutation Refresh($input: RefreshTokenInput!) { refreshToken(input: $input) { accessToken refreshToken } }`,
    { input: { refreshToken } },
    undefined,
    {},
    visitor,
  );
  return result.data?.refreshToken ?? null;
}

/**
 * Asks the API to delete the signed-in user's account (it ends every
 * session). Returns when it will be erased; null if the API refused.
 */
export async function apiRequestAccountDeletion(
  accessToken: string,
): Promise<{ deleteAfter: string } | null> {
  const result = await apiGraphql<{
    requestAccountDeletion: { deleteAfter: string; graceDays: number };
  }>(
    'mutation RequestAccountDeletion { requestAccountDeletion { deleteAfter graceDays } }',
    {},
    accessToken,
  );
  return result.data?.requestAccountDeletion ?? null;
}

const SIGN_OUT_TIMEOUT_MS = 4_000;

/**
 * Ends this browser's session on the API (its tokens stop working). Best
 * effort: signing out never fails or waits long because of it.
 */
export async function apiSignOut(accessToken: string): Promise<void> {
  await Promise.race([
    apiGraphql('mutation SignOut { signOut }', {}, accessToken).catch(
      () => undefined,
    ),
    new Promise<void>((resolve) => setTimeout(resolve, SIGN_OUT_TIMEOUT_MS)),
  ]);
}

/**
 * "¿Olvidaste tu contraseña?": the API emails a reset link when the account
 * exists and answers the same either way. Throws ApiRequestError (e.g.
 * TOO_MANY_REQUESTS) or ApiUnavailableError.
 */
export async function apiRequestPasswordReset(email: string): Promise<void> {
  const result = await apiGraphql<{ requestPasswordReset: boolean }>(
    REQUEST_PASSWORD_RESET_MUTATION,
    { input: { email } },
  );
  if (result.data?.requestPasswordReset) return;
  const error = result.errors?.[0];
  throw new ApiRequestError(
    error?.message ?? 'Password reset request failed',
    error?.extensions?.code,
    error?.extensions?.reason,
  );
}

/**
 * Sets a new password with the emailed link's token; the API ends every
 * session. Throws ApiRequestError (`reason`: resetLinkInvalid,
 * passwordTooShort, passwordTooLong) or ApiUnavailableError.
 */
export async function apiResetPassword(
  token: string,
  newPassword: string,
): Promise<void> {
  const result = await apiGraphql<{ resetPassword: boolean }>(
    RESET_PASSWORD_MUTATION,
    { input: { token, newPassword } },
  );
  if (result.data?.resetPassword) return;
  const error = result.errors?.[0];
  throw new ApiRequestError(
    error?.message ?? 'Password reset failed',
    error?.extensions?.code,
    error?.extensions?.reason,
  );
}
