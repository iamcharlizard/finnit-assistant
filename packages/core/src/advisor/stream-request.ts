import type { AdvisorErrorCode, AdvisorSendBody } from './events';
import type { AdvisorThreadError } from './turn-state';

/**
 * The REST request that sends a message (the answer streams back as SSE),
 * as plain data each app turns into its own `fetch` (web: through the BFF
 * `/api/advisor/*`; mobile: `expo/fetch` to the API with the bearer token),
 * and the mapping of HTTP errors before streaming to `AdvisorThreadError`.
 */

/** `/advisor/conversations/<id|new>/messages` (prefix it with the base URL). */
export function sendMessagePath(conversationId: string | null): string {
  const id = conversationId ? encodeURIComponent(conversationId) : 'new';
  return `/advisor/conversations/${id}/messages`;
}

/** `/advisor/conversations/<id>/cancel` (204). */
export function cancelTurnPath(conversationId: string): string {
  return `/advisor/conversations/${encodeURIComponent(conversationId)}/cancel`;
}

export interface AdvisorSendRequest {
  path: string;
  method: 'POST';
  headers: Record<string, string>;
  body: string;
}

/**
 * `stream: false` asks for the whole turn as a JSON array (the fallback
 * when streaming fails). Pass `token` where the app talks to the API
 * directly; the web BFF adds it from its cookie.
 */
export function buildSendRequest({
  conversationId,
  body,
  stream = true,
  token,
  locale,
}: {
  conversationId: string | null;
  body: AdvisorSendBody;
  stream?: boolean;
  token?: string | null;
  locale?: string;
}): AdvisorSendRequest {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    Accept: stream ? 'text/event-stream' : 'application/json',
  };
  if (token) headers.Authorization = `Bearer ${token}`;
  if (locale) headers['x-locale'] = locale;
  const payload: AdvisorSendBody = {};
  const text = body.text?.trim();
  if (text) payload.text = text;
  if (body.answer) {
    payload.answer = {
      questionId: body.answer.questionId,
      optionIds: [...body.answer.optionIds],
    };
  }
  return {
    path: sendMessagePath(conversationId),
    method: 'POST',
    headers,
    body: JSON.stringify(payload),
  };
}

/** Whether a response is the SSE stream (else read it as JSON). */
export function isEventStream(contentType: string | null | undefined): boolean {
  return (
    !!contentType && contentType.toLowerCase().includes('text/event-stream')
  );
}

const KNOWN: readonly AdvisorErrorCode[] = [
  'quota_exceeded',
  'feature_disabled',
  'consent_required',
  'ai_unavailable',
  'busy',
  'timeout',
  'cancelled',
  'invalid_request',
  'not_found',
  'internal',
];

function bodyObject(body: unknown): Record<string, unknown> | null {
  if (typeof body === 'string') {
    try {
      return bodyObject(JSON.parse(body));
    } catch {
      return null;
    }
  }
  return body && typeof body === 'object' && !Array.isArray(body)
    ? (body as Record<string, unknown>)
    : null;
}

/** An HTTP error before streaming (body as text or parsed JSON) → the error to show. */
export function advisorHttpError(
  status: number,
  body: unknown,
): AdvisorThreadError {
  const data = bodyObject(body);
  const raw = typeof data?.error === 'string' ? data.error : null;
  const named =
    raw && (KNOWN as readonly string[]).includes(raw)
      ? (raw as AdvisorErrorCode)
      : null;

  const code: AdvisorThreadError['code'] =
    named ??
    (status === 401
      ? 'unauthenticated'
      : status === 403
        ? 'feature_disabled'
        : status === 404
          ? 'not_found'
          : status === 409
            ? 'busy'
            : status === 429
              ? 'quota_exceeded'
              : status === 400
                ? 'invalid_request'
                : status === 503
                  ? 'ai_unavailable'
                  : status === 504
                    ? 'timeout'
                    : 'internal');

  const error: AdvisorThreadError = { code };
  if (code === 'quota_exceeded') {
    if (data?.period === 'day' || data?.period === 'month')
      error.period = data.period;
    if (typeof data?.resetAt === 'string') error.resetAt = data.resetAt;
  }
  return error;
}

/** A GraphQL error code (advisor operations) → the same codes. */
export function advisorGraphqlError(
  code: string | undefined,
): AdvisorThreadError {
  switch (code) {
    case 'FEATURE_DISABLED':
      return { code: 'feature_disabled' };
    case 'CONSENT_REQUIRED':
      return { code: 'consent_required' };
    case 'NOT_FOUND':
      return { code: 'not_found' };
    case 'NETWORK_ERROR':
      return { code: 'offline' };
    case 'UNAUTHENTICATED':
      return { code: 'unauthenticated' };
    default:
      return { code: 'internal' };
  }
}
