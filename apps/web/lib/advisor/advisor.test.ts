import { strict as assert } from 'node:assert';
import { describe, it } from 'node:test';

import type { AdvisorEvent } from '@finnit/core/advisor/events';

import { isSameOrigin, matchAdvisorRoute } from './routes';
import { cancelAdvisorTurn, sendAdvisorTurn } from './stream';

const ID = '3f2b8c1e-9a4d-4f6b-8e2a-1c5d7e9f0a1b';

describe('matchAdvisorRoute', () => {
  it('forwards sending to a conversation or a new one', () => {
    assert.deepEqual(matchAdvisorRoute('POST', ['conversations', ID, 'messages']), {
      kind: 'send',
      upstreamPath: `/advisor/conversations/${ID}/messages`,
    });
    assert.deepEqual(matchAdvisorRoute('POST', ['conversations', 'new', 'messages']), {
      kind: 'send',
      upstreamPath: '/advisor/conversations/new/messages',
    });
  });

  it('forwards cancelling only for a real id', () => {
    assert.deepEqual(matchAdvisorRoute('POST', ['conversations', ID, 'cancel']), {
      kind: 'cancel',
      upstreamPath: `/advisor/conversations/${ID}/cancel`,
    });
    assert.equal(matchAdvisorRoute('POST', ['conversations', 'new', 'cancel']), null);
  });

  it('rejects anything else', () => {
    assert.equal(matchAdvisorRoute('GET', ['conversations', ID, 'messages']), null);
    assert.equal(matchAdvisorRoute('POST', ['conversations', '..', 'messages']), null);
    assert.equal(matchAdvisorRoute('POST', ['conversations', ID]), null);
    assert.equal(
      matchAdvisorRoute('POST', ['conversations', ID, 'messages', 'x']),
      null,
    );
    assert.equal(matchAdvisorRoute('POST', ['users', ID, 'messages']), null);
    assert.equal(
      matchAdvisorRoute('POST', ['conversations', 'not-a-uuid', 'messages']),
      null,
    );
  });
});

const quota = {
  dailyLimit: 30,
  dailyLeft: 29,
  monthlyLimit: 300,
  monthlyLeft: 299,
  dailyResetAt: '2026-12-08T06:00:00.000Z',
  monthlyResetAt: '2027-01-01T06:00:00.000Z',
};

const EVENTS: AdvisorEvent[] = [
  { type: 'turn.start', conversationId: ID, userMessageId: 'u1', messageId: 'm1' },
  { type: 'tool.start', callId: 'c1', name: 'get_debts' },
  { type: 'text.delta', text: 'Hola ' },
  { type: 'text.delta', text: 'mundo' },
  { type: 'turn.end', messageId: 'm1', status: 'complete', quota },
];

/** The SSE body cut in awkward places (mid-frame, mid-character). */
function chunkedSse(events: AdvisorEvent[], size: number): ReadableStream<Uint8Array> {
  const bytes = new TextEncoder().encode(
    `: keepalive\n\n${events.map((e) => `data: ${JSON.stringify(e)}\r\n\r\n`).join('')}`,
  );
  let offset = 0;
  return new ReadableStream({
    pull(controller) {
      if (offset >= bytes.length) return controller.close();
      controller.enqueue(bytes.slice(offset, offset + size));
      offset += size;
    },
  });
}

function fakeFetch(response: () => Response) {
  const calls: { url: string; init: RequestInit }[] = [];
  const impl = (async (url: string, init: RequestInit) => {
    calls.push({ url, init });
    return response();
  }) as unknown as typeof fetch;
  return { impl, calls };
}

describe('isSameOrigin', () => {
  it('accepts only this site', () => {
    assert.equal(isSameOrigin('https://finnit.app', 'finnit.app'), true);
    assert.equal(isSameOrigin('http://localhost:3001', 'localhost:3001'), true);
    assert.equal(isSameOrigin('https://evil.example', 'finnit.app'), false);
  });

  it('refuses a missing, null or malformed origin without throwing', () => {
    assert.equal(isSameOrigin(null, 'finnit.app'), false);
    assert.equal(isSameOrigin('null', 'finnit.app'), false);
    assert.equal(isSameOrigin('not a url', 'finnit.app'), false);
    assert.equal(isSameOrigin('https://finnit.app', null), false);
  });
});

describe('sendAdvisorTurn', () => {
  it('reads a chunked event stream through the BFF', async () => {
    for (const size of [1, 7, 64, 4096]) {
      const { impl, calls } = fakeFetch(
        () =>
          new Response(chunkedSse(EVENTS, size), {
            headers: { 'content-type': 'text/event-stream; charset=utf-8' },
          }),
      );
      const got: AdvisorEvent[] = [];
      const result = await sendAdvisorTurn({
        conversationId: null,
        body: { text: '  ¿Cómo voy?  ' },
        locale: 'es',
        onEvent: (e) => got.push(e),
        fetchImpl: impl,
      });
      assert.deepEqual(result, { ok: true });
      assert.deepEqual(got, EVENTS, `chunk size ${size}`);
      assert.equal(calls[0]!.url, '/api/advisor/conversations/new/messages');
      const headers = calls[0]!.init.headers as Record<string, string>;
      assert.equal(headers.Accept, 'text/event-stream');
      assert.equal(headers['x-locale'], 'es');
      assert.equal(calls[0]!.init.body, JSON.stringify({ text: '¿Cómo voy?' }));
    }
  });

  it('reads the JSON fallback', async () => {
    const { impl } = fakeFetch(() => Response.json(EVENTS));
    const got: AdvisorEvent[] = [];
    const result = await sendAdvisorTurn({
      conversationId: ID,
      body: { text: 'x' },
      onEvent: (e) => got.push(e),
      fetchImpl: impl,
    });
    assert.deepEqual(result, { ok: true });
    assert.equal(got.length, EVENTS.length);
  });

  it('maps HTTP errors before streaming', async () => {
    const { impl } = fakeFetch(() =>
      Response.json(
        { error: 'quota_exceeded', period: 'day', resetAt: quota.dailyResetAt },
        { status: 429 },
      ),
    );
    const result = await sendAdvisorTurn({
      conversationId: ID,
      body: { text: 'x' },
      onEvent: () => assert.fail('no events'),
      fetchImpl: impl,
    });
    assert.deepEqual(result, {
      ok: false,
      started: false,
      error: { code: 'quota_exceeded', period: 'day', resetAt: quota.dailyResetAt },
    });
  });

  it('reports a stream cut before the turn ended', async () => {
    const { impl } = fakeFetch(
      () =>
        new Response(chunkedSse(EVENTS.slice(0, 3), 16), {
          headers: { 'content-type': 'text/event-stream' },
        }),
    );
    const result = await sendAdvisorTurn({
      conversationId: ID,
      body: { text: 'x' },
      onEvent: () => {},
      fetchImpl: impl,
    });
    assert.deepEqual(result, { ok: false, started: true, error: { code: 'internal' } });
  });

  it('no connection is offline; an abort is cancelled', async () => {
    const offline = (async () => {
      throw new TypeError('fetch failed');
    }) as unknown as typeof fetch;
    const r1 = await sendAdvisorTurn({
      conversationId: ID,
      body: { text: 'x' },
      onEvent: () => {},
      fetchImpl: offline,
    });
    assert.deepEqual(r1, { ok: false, started: false, error: { code: 'offline' } });

    const controller = new AbortController();
    controller.abort();
    const aborted = (async () => {
      throw new DOMException('aborted', 'AbortError');
    }) as unknown as typeof fetch;
    const r2 = await sendAdvisorTurn({
      conversationId: ID,
      body: { text: 'x' },
      signal: controller.signal,
      onEvent: () => {},
      fetchImpl: aborted,
    });
    assert.deepEqual(r2, { ok: false, started: false, error: { code: 'cancelled' } });
  });
});

describe('cancelAdvisorTurn', () => {
  it('posts to the cancel path', async () => {
    const { impl, calls } = fakeFetch(() => new Response(null, { status: 204 }));
    await cancelAdvisorTurn(ID, impl);
    assert.equal(calls[0]!.url, `/api/advisor/conversations/${ID}/cancel`);
    assert.equal(calls[0]!.init.method, 'POST');
  });
});
