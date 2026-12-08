import 'server-only';

import { cache } from 'react';
import { cookies } from 'next/headers';

import { apiGraphql, type AuthUser } from '@/lib/api/finnit-api';
import { PRIVACY_COOKIE, privacyHeaders } from '@/lib/privacy/cookie';
import { ACCESS_COOKIE } from './cookies';

const ME_FIELDS = 'id name email role isMaster';
const SIGN_IN_FIELDS = 'hasPassword hasGoogle hasApple';

/** The API doesn't know one of `fields` yet (validation error naming it). */
function lacksField(
  errors: { message: string; extensions?: { code?: string } }[] | undefined,
  fields: RegExp,
): boolean {
  return Boolean(
    errors?.some(
      (e) =>
        fields.test(e.message) &&
        (e.extensions?.code === 'GRAPHQL_VALIDATION_FAILED' ||
          /cannot query field/i.test(e.message)),
    ),
  );
}

/**
 * The signed-in user, for server components. Once per request (React
 * cache). proxy.ts already renewed the token, so null means no session.
 *
 * `locale` is the user's language preference; an API without that field
 * still works (the query is retried without it and `locale` is null). The
 * same goes for the sign-in methods (`hasPassword`…: then undefined).
 */
export const getCurrentUser = cache(async (): Promise<AuthUser | null> => {
  const store = await cookies();
  const accessToken = store.get(ACCESS_COOKIE)?.value;
  if (!accessToken) return null;
  const unlock = privacyHeaders(store.get(PRIVACY_COOKIE)?.value);
  const me = (fields: string, extra = '') =>
    apiGraphql<{ me: AuthUser; privacyStatus?: AuthUser['privacy'] }>(
      `query Me { me { ${fields} } ${extra} }`,
      {},
      accessToken,
      unlock,
    ).catch(() => null);

  const full = `${ME_FIELDS} locale avatar { source url version }`;
  const privacy = 'privacyStatus { hasPin unlocked }';
  let result = await me(`${full} ${SIGN_IN_FIELDS}`, privacy);
  // An API without the sign-in methods yet: Ajustes hides those rows.
  if (
    !result?.data?.me &&
    lacksField(result?.errors, /\b(hasPassword|hasGoogle|hasApple)\b/)
  ) {
    result = await me(full, privacy);
  }
  if (!result?.data?.me && lacksField(result?.errors, /\blocale\b/)) {
    result = await me(ME_FIELDS);
  }
  const user = result?.data?.me;
  return user
    ? {
        ...user,
        locale: user.locale ?? null,
        privacy: result?.data?.privacyStatus ?? {
          hasPin: false,
          unlocked: false,
        },
      }
    : null;
});

export function isAdmin(user: Pick<AuthUser, 'role'> | null): boolean {
  return user?.role === 'admin';
}
