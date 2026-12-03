import { strict as assert } from 'node:assert';
import { describe, it } from 'node:test';

import {
  messagePreview,
  parseSupportFilters,
  receivedAt,
  replyHref,
  requestToOpen,
  supportHref,
} from './support';

describe('support requests (admin)', () => {
  it('reads the filters from the URL and ignores unknown values', () => {
    assert.deepEqual(
      parseSupportFilters({ status: 'in_progress', topic: 'banks' }),
      { status: 'in_progress', topic: 'banks' },
    );
    assert.deepEqual(
      parseSupportFilters({ status: 'closed', topic: ['privacy', 'banks'] }),
      { topic: 'privacy' },
    );
    assert.deepEqual(parseSupportFilters({}), {});
  });

  it('builds the list URL for the filters', () => {
    assert.equal(supportHref({}), '/admin/support');
    assert.equal(
      supportHref({ status: 'new', topic: 'app_bug' }),
      '/admin/support?status=new&topic=app_bug',
    );
  });

  it('opens only plausible ids', () => {
    assert.equal(requestToOpen({ request: 'sr-1' }), 'sr-1');
    assert.equal(requestToOpen({ request: '../x' }), null);
    assert.equal(requestToOpen({}), null);
  });

  it('shows the time it arrived in Mexico City', () => {
    assert.equal(receivedAt('2026-11-06T02:15:00.000Z'), '2026-11-05 20:15');
  });

  it('previews the first line of the message', () => {
    assert.equal(messagePreview('\n  Hola  \nmore'), 'Hola');
    assert.equal(messagePreview('a'.repeat(100), 10), `${'a'.repeat(9)}…`);
  });

  it('answers by email with a subject', () => {
    assert.equal(
      replyHref({ email: 'ada@example.com' }, 'Re: tu mensaje'),
      'mailto:ada@example.com?subject=Re%3A%20tu%20mensaje',
    );
  });
});
