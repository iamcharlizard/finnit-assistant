import { NextResponse, type NextRequest } from 'next/server';

import { apiRefresh, visitorOf } from '@/lib/api/finnit-api';
import {
  ACCESS_COOKIE,
  REFRESH_COOKIE,
  REMEMBER_COOKIE,
  clearSession,
  writeSession,
  type SessionTokens,
} from '@/lib/auth/cookies';
import { isExpiring } from '@/lib/auth/jwt';
import { routeDecision } from '@/lib/auth/route-access';
import { PATHNAME_HEADER } from '@/lib/nav/pathname-header';

/**
 * Runs before every page and /api route:
 * - renews the access token with the refresh token when it is about to
 *   expire (15 min tokens), so pages and /api/graphql always get a fresh one;
 * - sends visitors without a session to /login (pages) or answers 401
 *   (/api), except on the public paths in lib/auth/route-access.ts (the
 *   landing, sign-in); signed-in users are sent away only from /login.
 */
export async function proxy(request: NextRequest) {
  const { pathname, search } = request.nextUrl;

  let access = request.cookies.get(ACCESS_COOKIE)?.value;
  const refresh = request.cookies.get(REFRESH_COOKIE)?.value;
  let renewed: SessionTokens | null = null;
  let refreshFailed = false;

  if (refresh && isExpiring(access)) {
    renewed = await apiRefresh(refresh, visitorOf(request.headers)).catch(
      () => null,
    );
    if (renewed) access = renewed.accessToken;
    else refreshFailed = true;
  }
  const signedIn = Boolean(access) && !isExpiring(access, Date.now(), 0);

  let response: NextResponse;
  const decision = routeDecision({ pathname, search, signedIn });
  if (decision.kind === 'unauthorized') {
    response = NextResponse.json(
      {
        errors: [
          { message: 'Unauthorized', extensions: { code: 'UNAUTHENTICATED' } },
        ],
      },
      { status: 401 },
    );
  } else if (decision.kind === 'login') {
    const login = new URL('/login', request.url);
    if (decision.next) login.searchParams.set('next', decision.next);
    response = NextResponse.redirect(login);
  } else if (decision.kind === 'dashboard') {
    response = NextResponse.redirect(new URL('/dashboard', request.url));
  } else {
    if (renewed) {
      // Hand the fresh token to this same request, not only to the browser.
      request.cookies.set(ACCESS_COOKIE, renewed.accessToken);
      request.cookies.set(REFRESH_COOKIE, renewed.refreshToken);
    }
    // The path, for layouts that redirect by it (an admin outside the panel).
    const headers = new Headers(request.headers);
    headers.set(PATHNAME_HEADER, pathname);
    response = NextResponse.next({ request: { headers } });
  }

  if (renewed) {
    writeSession(
      response.cookies,
      renewed,
      request.cookies.get(REMEMBER_COOKIE)?.value === '1',
    );
  } else if (refreshFailed) {
    clearSession(response.cookies);
  }
  return response;
}

export const config = {
  // Everything except Next internals, static files, the web manifest,
  // Vercel's own routes (Web Analytics script and beacons) and /.well-known
  // (universal links files: Apple and Google fetch them without cookies).
  matcher: [
    '/((?!_next/static|_next/image|_vercel|\\.well-known|favicon.ico|manifest.webmanifest|.*\\.(?:png|jpg|jpeg|svg|webp|ico|woff2?)$).*)',
  ],
};
