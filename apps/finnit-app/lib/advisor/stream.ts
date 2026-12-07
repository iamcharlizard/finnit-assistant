import { fetch as expoFetch } from 'expo/fetch';

import type { AdvisorEvent, AdvisorSendBody } from '@finnit/core/advisor/events';
import { createEventDecoder, parseEventArray } from '@finnit/core/advisor/stream';
import {
  advisorHttpError,
  buildSendRequest,
  cancelTurnPath,
  isEventStream,
} from '@finnit/core/advisor/stream-request';
import type { AdvisorThreadError } from '@finnit/core/advisor/turn-state';

import { API_ORIGIN } from '@/lib/api/config';
import { sessionHeaders } from '@/lib/device/client-info';
import { graphqlClient } from '@/lib/graphql/client';
import { privacyUnlockToken, readItem } from '@/lib/session/storage';

/** A turn that failed: the error to show (core's codes). */
export class AdvisorTurnError extends Error {
  constructor(
    readonly error: AdvisorThreadError,
    /**
     * The API took the message (an event stream started) but the answer was
     * lost before its first event: the server may have saved it, charged it
     * and still be writing the answer, so reload the conversation instead of
     * sending it again.
     */
    readonly reload = false,
  ) {
    super(`Advisor turn failed (${error.code})`);
    this.name = 'AdvisorTurnError';
  }
}

type FetchResponse = Awaited<ReturnType<typeof expoFetch>>;

/** Renews the tokens through the GraphQL client (its auth exchange refreshes them). */
async function renewSession(): Promise<void> {
  await graphqlClient.query('query Me { me { id } }', {}, { requestPolicy: 'network-only' }).toPromise();
}

/** The headers every request carries (session, language, privacy PIN), like the urql client. */
function commonHeaders(): Record<string, string> {
  const privacy = privacyUnlockToken();
  return { ...sessionHeaders(), ...(privacy ? { 'x-privacy-unlock': privacy } : {}) };
}

async function post(
  conversationId: string | null,
  body: AdvisorSendBody,
  stream: boolean,
  locale: string,
  signal: AbortSignal,
): Promise<FetchResponse> {
  const send = () => {
    const request = buildSendRequest({ conversationId, body, stream, token: readItem('accessToken'), locale });
    return expoFetch(`${API_ORIGIN}${request.path}`, {
      method: request.method,
      headers: { ...commonHeaders(), ...request.headers },
      body: request.body,
      signal,
    });
  };
  let response = await send();
  if (response.status === 401) {
    await renewSession();
    response = await send();
  }
  return response;
}

async function failure(response: FetchResponse): Promise<AdvisorTurnError> {
  const text = await response.text().catch(() => '');
  return new AdvisorTurnError(advisorHttpError(response.status, text));
}

/** Reads the SSE body; returns how many events arrived (throws what broke the stream). */
async function readStream(response: FetchResponse, onEvent: (event: AdvisorEvent) => void): Promise<number> {
  const reader = response.body!.getReader();
  const decoder = createEventDecoder();
  const text = new TextDecoder();
  let count = 0;
  const deliver = (events: AdvisorEvent[]) => {
    for (const event of events) {
      count++;
      onEvent(event);
    }
  };
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      if (value) deliver(decoder.push(text.decode(value, { stream: true })));
    }
    deliver(decoder.push(text.decode()));
    deliver(decoder.end());
  } catch (error) {
    // Partial answers stay on screen; the caller decides about the rest.
    (error as { advisorEvents?: number }).advisorEvents = count;
    throw error;
  }
  return count;
}

async function readJson(response: FetchResponse, onEvent: (event: AdvisorEvent) => void): Promise<number> {
  const events = parseEventArray(await response.json());
  events.forEach(onEvent);
  return events.length;
}

const isAbort = (error: unknown) => (error as { name?: string } | null)?.name === 'AbortError';

/**
 * Sends one message to the advisor and feeds every event of the answer to
 * `onEvent` as it arrives (`POST /advisor/conversations/<id|new>/messages`,
 * SSE through `expo/fetch`). Same API, token (renewed once on a 401),
 * session headers, language and privacy unlock as the GraphQL client. A
 * response that isn't an event stream is read as the JSON array of events
 * (same response, never a second POST). Only when the request failed before
 * any response does it ask once more, for the whole turn as JSON. An event
 * stream that breaks before its first event throws with `reload` (the
 * server already has the message). Aborting `signal` only stops reading
 * (throws `cancelled`): the API keeps writing the answer until
 * `cancelAdvisorTurn` is called.
 */
export async function streamAdvisorTurn({
  conversationId,
  body,
  locale,
  signal,
  onEvent,
}: {
  conversationId: string | null;
  body: AdvisorSendBody;
  locale: string;
  signal: AbortSignal;
  onEvent: (event: AdvisorEvent) => void;
}): Promise<void> {
  const readAll = async (response: FetchResponse) => {
    if ((await readJson(response, onEvent)) === 0) throw new AdvisorTurnError({ code: 'internal' });
  };
  try {
    let response: FetchResponse;
    try {
      response = await post(conversationId, body, true, locale, signal);
    } catch (error) {
      if (isAbort(error) || signal.aborted) throw error;
      // No response at all: ask once more, for the whole turn as JSON.
      response = await post(conversationId, body, false, locale, signal);
    }
    if (!response.ok) throw await failure(response);
    if (!isEventStream(response.headers.get('content-type'))) return await readAll(response);
    if (!response.body) throw new AdvisorTurnError({ code: 'internal' }, true);
    let count: number;
    try {
      count = await readStream(response, onEvent);
    } catch (error) {
      if (isAbort(error) || signal.aborted) throw error;
      const reload = ((error as { advisorEvents?: number }).advisorEvents ?? 0) === 0;
      throw new AdvisorTurnError({ code: 'internal' }, reload);
    }
    if (count === 0) throw new AdvisorTurnError({ code: 'internal' }, true);
  } catch (error) {
    if (error instanceof AdvisorTurnError) throw error;
    if (isAbort(error) || signal.aborted) throw new AdvisorTurnError({ code: 'cancelled' });
    // No answer at all: most likely the connection.
    throw new AdvisorTurnError({ code: 'offline' });
  }
}

/** Tells the API to stop writing the answer (best effort, 204). */
export async function cancelAdvisorTurn(conversationId: string): Promise<void> {
  const token = readItem('accessToken');
  try {
    await expoFetch(`${API_ORIGIN}${cancelTurnPath(conversationId)}`, {
      method: 'POST',
      headers: { ...commonHeaders(), ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    });
  } catch {
    // Best effort: without it the server finishes the answer (it stays in
    // the conversation).
  }
}
