import {
  createEventDecoder,
  parseEventArray,
} from '@finnit/core/advisor/stream';
import {
  advisorHttpError,
  buildSendRequest,
  cancelTurnPath,
  isEventStream,
} from '@finnit/core/advisor/stream-request';
import type {
  AdvisorEvent,
  AdvisorSendBody,
} from '@finnit/core/advisor/events';
import type { AdvisorThreadError } from '@finnit/core/advisor/turn-state';

/**
 * The advisor's turn from the browser: POST to this site's BFF
 * (/api/advisor/…, which adds the session) and read the answer as it
 * streams, handing every event to `onEvent`. A response that isn't an
 * event stream is read as the JSON fallback (the same events as an array).
 */

/** The BFF prefix in front of the API's advisor paths. */
export const ADVISOR_BFF = '/api';

export interface SendTurnOptions {
  conversationId: string | null;
  body: AdvisorSendBody;
  locale?: string;
  /**
   * Abort to stop reading. The API keeps writing the turn: call
   * `cancelAdvisorTurn` to stop it there.
   */
  signal?: AbortSignal;
  onEvent: (event: AdvisorEvent) => void;
  /** Tests pass their own. */
  fetchImpl?: typeof fetch;
}

export type SendTurnResult =
  | { ok: true }
  | {
      ok: false;
      error: AdvisorThreadError;
      /** Some events already arrived (the thread has a turn on screen). */
      started: boolean;
    };

const isAbort = (e: unknown) =>
  e instanceof Error && (e.name === 'AbortError' || e.name === 'TimeoutError');

export async function sendAdvisorTurn({
  conversationId,
  body,
  locale,
  signal,
  onEvent,
  fetchImpl = fetch,
}: SendTurnOptions): Promise<SendTurnResult> {
  const request = buildSendRequest({ conversationId, body, locale });
  let started = false;
  let ended = false;
  const emit = (event: AdvisorEvent) => {
    started = true;
    if (event.type === 'turn.end' || event.type === 'error') ended = true;
    onEvent(event);
  };
  const fail = (error: AdvisorThreadError): SendTurnResult => ({
    ok: false,
    error,
    started,
  });

  let response: Response;
  try {
    response = await fetchImpl(`${ADVISOR_BFF}${request.path}`, {
      method: request.method,
      headers: request.headers,
      body: request.body,
      signal,
    });
  } catch (e) {
    return fail({ code: signal?.aborted || isAbort(e) ? 'cancelled' : 'offline' });
  }

  if (!response.ok) {
    const text = await response.text().catch(() => '');
    return fail(advisorHttpError(response.status, text));
  }

  try {
    if (isEventStream(response.headers.get('content-type')) && response.body) {
      const decoder = createEventDecoder();
      const text = new TextDecoder();
      const reader = response.body.getReader();
      for (;;) {
        const { value, done } = await reader.read();
        if (done) break;
        for (const event of decoder.push(text.decode(value, { stream: true }))) {
          emit(event);
        }
      }
      for (const event of decoder.push(text.decode())) emit(event);
      for (const event of decoder.end()) emit(event);
    } else {
      const json: unknown = await response.json();
      for (const event of parseEventArray(json)) emit(event);
    }
  } catch (e) {
    if (ended) return { ok: true };
    return fail({
      code: signal?.aborted || isAbort(e) ? 'cancelled' : 'offline',
    });
  }

  // The stream closed without saying how the turn ended (connection cut).
  if (!ended) return fail({ code: 'internal' });
  return { ok: true };
}

/** Asks the API to stop a running turn (best effort). */
export async function cancelAdvisorTurn(
  conversationId: string,
  fetchImpl: typeof fetch = fetch,
): Promise<void> {
  try {
    await fetchImpl(`${ADVISOR_BFF}${cancelTurnPath(conversationId)}`, {
      method: 'POST',
    });
  } catch {
    // Best effort: without it the server finishes the answer (it stays in
    // the conversation).
  }
}
