import { strict as assert } from 'node:assert';
import { describe, it } from 'node:test';

import { testLocalizer } from '../i18n/testing';
import { advisorErrorText, quotaExhausted, quotaHint } from './errors';
import {
  advisorGraphqlError,
  advisorHttpError,
  buildSendRequest,
  cancelTurnPath,
  isEventStream,
  sendMessagePath,
} from './stream-request';

const es = testLocalizer('es');

describe('advisor send request', () => {
  it('builds paths', () => {
    assert.equal(sendMessagePath(null), '/advisor/conversations/new/messages');
    assert.equal(
      sendMessagePath('c 1'),
      '/advisor/conversations/c%201/messages',
    );
    assert.equal(cancelTurnPath('c1'), '/advisor/conversations/c1/cancel');
  });

  it('builds the streaming and JSON requests', () => {
    const req = buildSendRequest({
      conversationId: 'c1',
      body: { text: '  hola ' },
      token: 'tok',
      locale: 'es',
    });
    assert.equal(req.method, 'POST');
    assert.equal(req.headers.Accept, 'text/event-stream');
    assert.equal(req.headers.Authorization, 'Bearer tok');
    assert.equal(req.headers['x-locale'], 'es');
    assert.deepEqual(JSON.parse(req.body), { text: 'hola' });
    const json = buildSendRequest({
      conversationId: null,
      body: { answer: { questionId: 'shared', optionIds: ['no'] } },
      stream: false,
    });
    assert.equal(json.headers.Accept, 'application/json');
    assert.equal(json.headers.Authorization, undefined);
    assert.equal(json.path, '/advisor/conversations/new/messages');
    assert.deepEqual(JSON.parse(json.body), {
      answer: { questionId: 'shared', optionIds: ['no'] },
    });
    assert.equal(isEventStream('text/event-stream; charset=utf-8'), true);
    assert.equal(isEventStream('application/json'), false);
  });

  it('maps HTTP errors', () => {
    assert.deepEqual(advisorHttpError(403, { error: 'feature_disabled' }), {
      code: 'feature_disabled',
    });
    assert.deepEqual(advisorHttpError(403, '{"error":"consent_required"}'), {
      code: 'consent_required',
    });
    assert.deepEqual(
      advisorHttpError(429, {
        error: 'quota_exceeded',
        period: 'month',
        resetAt: '2027-01-01T06:00:00.000Z',
      }),
      {
        code: 'quota_exceeded',
        period: 'month',
        resetAt: '2027-01-01T06:00:00.000Z',
      },
    );
    assert.deepEqual(advisorHttpError(409, { error: 'busy' }), {
      code: 'busy',
    });
    assert.deepEqual(advisorHttpError(404, 'Not Found'), { code: 'not_found' });
    assert.deepEqual(advisorHttpError(401, null), { code: 'unauthenticated' });
    assert.deepEqual(advisorHttpError(502, '<html>'), { code: 'internal' });
    assert.deepEqual(advisorGraphqlError('FEATURE_DISABLED'), {
      code: 'feature_disabled',
    });
    assert.deepEqual(advisorGraphqlError('NETWORK_ERROR'), { code: 'offline' });
  });

  it('explains errors and the quota', () => {
    assert.equal(
      advisorErrorText(
        {
          code: 'quota_exceeded',
          period: 'month',
          resetAt: '2027-01-01T06:00:00.000Z',
        },
        es,
        '2026-12-07',
      ),
      'Ya usaste tus mensajes de este mes. Podrás escribir de nuevo el 1 de enero de 2027.',
    );
    assert.match(
      advisorErrorText({ code: 'quota_exceeded', period: 'day' }, es),
      /mañana/,
    );
    assert.equal(
      advisorErrorText({ code: 'offline' }, es),
      'Necesitas conexión para usar el asesor.',
    );
    assert.equal(quotaHint({ dailyLeft: 20, monthlyLeft: 200 }, es), null);
    assert.equal(
      quotaHint({ dailyLeft: 3, monthlyLeft: 200 }, es),
      'Te quedan 3 mensajes hoy',
    );
    assert.equal(
      quotaHint({ dailyLeft: 1, monthlyLeft: 200 }, es),
      'Te queda 1 mensaje hoy',
    );
    assert.equal(
      quotaHint({ dailyLeft: 20, monthlyLeft: 4 }, es),
      'Te quedan 4 mensajes este mes',
    );
    assert.deepEqual(
      quotaExhausted({
        dailyLeft: 0,
        monthlyLeft: 5,
        dailyResetAt: 'd',
        monthlyResetAt: 'm',
      }),
      { code: 'quota_exceeded', period: 'day', resetAt: 'd' },
    );
  });
});
