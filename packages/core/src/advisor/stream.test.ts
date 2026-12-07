import { strict as assert } from 'node:assert';
import { describe, it } from 'node:test';

import type { AdvisorEvent } from './events';
import { createEventDecoder, parseEventArray } from './stream';

const start: AdvisorEvent = {
  type: 'turn.start',
  conversationId: 'c1',
  userMessageId: 'u1',
  messageId: 'm1',
};
const delta: AdvisorEvent = { type: 'text.delta', text: 'Hola\nmundo' };
const frame = (e: unknown) => `data: ${JSON.stringify(e)}\n\n`;

describe('advisor SSE decoder', () => {
  it('reads several frames in one chunk', () => {
    const d = createEventDecoder();
    assert.deepEqual(d.push(frame(start) + frame(delta)), [start, delta]);
  });

  it('joins a data line split across chunks', () => {
    const d = createEventDecoder();
    const text = frame(start);
    const out: AdvisorEvent[] = [];
    for (const ch of text) out.push(...d.push(ch));
    assert.deepEqual(out, [start]);
  });

  it('handles \\r\\n, even split between chunks', () => {
    const d = createEventDecoder();
    const text = `data: ${JSON.stringify(delta)}\r\n\r\n`;
    const cut = text.indexOf('\r\n') + 1; // between \r and \n
    assert.deepEqual(d.push(text.slice(0, cut)), []);
    assert.deepEqual(d.push(text.slice(cut)), [delta]);
  });

  it('ignores comments, keepalives and other fields', () => {
    const d = createEventDecoder();
    const out = d.push(
      `: keepalive\n\nevent: message\nid: 3\n${frame(start)}:ping\n\n`,
    );
    assert.deepEqual(out, [start]);
  });

  it('drops invalid JSON and unknown events', () => {
    const d = createEventDecoder();
    const out = d.push(
      `data: {not json\n\n${frame({ type: 'nope' })}${frame({ type: 'block', block: { id: 'b1' } })}${frame(delta)}`,
    );
    assert.deepEqual(out, [delta]);
  });

  it('joins multi-line data with newlines', () => {
    const d = createEventDecoder();
    const json = JSON.stringify(delta, null, 2).split('\n');
    const out = d.push(json.map((l) => `data: ${l}`).join('\n') + '\n\n');
    assert.deepEqual(out, [delta]);
  });

  it('flushes a last frame without its blank line on end()', () => {
    const d = createEventDecoder();
    assert.deepEqual(d.push(`data: ${JSON.stringify(start)}`), []);
    assert.deepEqual(d.end(), [start]);
    assert.deepEqual(d.end(), []);
  });

  it('parses the JSON fallback', () => {
    assert.deepEqual(parseEventArray([start, { type: 'x' }, 3, delta]), [
      start,
      delta,
    ]);
    assert.deepEqual(parseEventArray({ events: [start] }), [start]);
    assert.deepEqual(parseEventArray('nope'), []);
  });
});
