import { cookies } from 'next/headers';
import { NextResponse, type NextRequest } from 'next/server';

import {
  ADVISOR_FORWARDED_HEADERS,
  MAX_ADVISOR_BODY_BYTES,
  isSameOrigin,
  matchAdvisorRoute,
} from '@/lib/advisor/routes';
import { apiUrl, visitorHeaders } from '@/lib/api/finnit-api';
import { ACCESS_COOKIE } from '@/lib/auth/cookies';
import { PRIVACY_COOKIE, privacyHeaders } from '@/lib/privacy/cookie';
import { isLocale } from '@finnit/core/i18n/locales';

/** A turn may run tools and several model rounds. */
export const maxDuration = 120;
export const runtime = 'nodejs';

type Context = { params: Promise<{ path: string[] }> };

const error = (code: string, status: number) =>
  NextResponse.json(
    { error: code },
    { status, headers: { 'cache-control': 'private, no-store' } },
  );

/**
 * The advisor's REST endpoints for the browser: sending a message (the
 * answer streams back as Server-Sent Events) and stopping a turn. Like
 * /api/graphql it adds the session's access token, the privacy unlock and
 * the visitor's IP (with the BFF secret), and streams the API's answer
 * through untouched. proxy.ts already renewed the token and answers 401
 * without a session. Only the routes in lib/advisor/routes.ts exist.
 */
export async function POST(request: NextRequest, { params }: Context) {
  const route = matchAdvisorRoute('POST', (await params).path);
  if (!route) return error('not_found', 404);

  // Only this site's pages may use the session (defense in depth with SameSite).
  if (!isSameOrigin(request.headers.get('origin'), request.headers.get('host'))) {
    return error('forbidden', 403);
  }

  let body: string | undefined;
  if (route.kind === 'send') {
    body = await request.text();
    if (body.length > MAX_ADVISOR_BODY_BYTES) {
      return error('invalid_request', 413);
    }
  }

  const store = await cookies();
  const accessToken = store.get(ACCESS_COOKIE)?.value;
  const locale = request.headers.get('x-locale');
  const headers: Record<string, string> = {
    ...(await visitorHeaders()),
    ...privacyHeaders(store.get(PRIVACY_COOKIE)?.value),
    ...(accessToken ? { authorization: `Bearer ${accessToken}` } : {}),
    ...(isLocale(locale) ? { 'x-locale': locale } : {}),
  };
  if (route.kind === 'send') {
    headers['content-type'] = 'application/json';
    // The JSON fallback (whole turn as an array) or the stream.
    headers.accept = request.headers
      .get('accept')
      ?.toLowerCase()
      .includes('application/json')
      ? 'application/json'
      : 'text/event-stream';
  }

  let upstream: Response;
  try {
    upstream = await fetch(`${apiUrl()}${route.upstreamPath}`, {
      method: 'POST',
      headers,
      body,
      cache: 'no-store',
      // The browser's stop (or leaving the page) only ends this request: the
      // API keeps writing the turn until /cancel is called.
      signal: AbortSignal.any([
        request.signal,
        AbortSignal.timeout(maxDuration * 1000),
      ]),
    });
  } catch (e) {
    if (request.signal.aborted) return error('cancelled', 499);
    if (e instanceof Error && e.name === 'TimeoutError') {
      return error('timeout', 504);
    }
    return error('ai_unavailable', 502);
  }

  const responseHeaders = new Headers({
    'cache-control': 'no-store',
    'x-accel-buffering': 'no',
    'x-content-type-options': 'nosniff',
  });
  for (const name of ADVISOR_FORWARDED_HEADERS) {
    const value = upstream.headers.get(name);
    if (value) responseHeaders.set(name, value);
  }
  return new NextResponse(upstream.status === 204 ? null : upstream.body, {
    status: upstream.status,
    headers: responseHeaders,
  });
}
