/**
 * What /api/advisor/* may forward to the API's advisor REST endpoints.
 * Anything else is a 404: the upstream path is rebuilt from literals plus a
 * checked id, never from the raw request path.
 *
 * - POST conversations/{uuid|new}/messages  (the turn, streamed as SSE)
 * - POST conversations/{uuid}/cancel        (204)
 */

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** The message body is small (a question or an answer). */
export const MAX_ADVISOR_BODY_BYTES = 16_000;

export type AdvisorRoute =
  | { kind: 'send'; upstreamPath: string }
  | { kind: 'cancel'; upstreamPath: string };

export function matchAdvisorRoute(
  method: string,
  segments: ReadonlyArray<string>,
): AdvisorRoute | null {
  if (method !== 'POST' || segments.length !== 3) return null;
  const [first, id, action] = segments;
  if (first !== 'conversations' || !id) return null;
  if (action === 'messages' && (id === 'new' || UUID.test(id))) {
    return {
      kind: 'send',
      upstreamPath: `/advisor/conversations/${id === 'new' ? 'new' : id.toLowerCase()}/messages`,
    };
  }
  if (action === 'cancel' && UUID.test(id)) {
    return {
      kind: 'cancel',
      upstreamPath: `/advisor/conversations/${id.toLowerCase()}/cancel`,
    };
  }
  return null;
}

/**
 * Whether a request's `Origin` is this site (its `Host`). A missing,
 * `null` or malformed origin is never this site.
 */
export function isSameOrigin(
  origin: string | null | undefined,
  host: string | null | undefined,
): boolean {
  if (!origin || !host) return false;
  try {
    return new URL(origin).host === host;
  } catch {
    return false;
  }
}

/** Upstream response headers the browser gets back. */
export const ADVISOR_FORWARDED_HEADERS = ['content-type', 'retry-after'] as const;
