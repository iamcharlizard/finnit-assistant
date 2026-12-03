import { strict as assert } from 'node:assert';
import { describe, it } from 'node:test';

import {
  ACCOUNT_RESTORED_COOKIE,
  deletedDay,
  deletedLoginPath,
  hasAccountRestoredMark,
  markAccountRestored,
} from './account-deletion';
import type { CookieWriter } from './cookies';

function recorder() {
  const set: Record<string, { value: string; httpOnly: boolean }> = {};
  const writer: CookieWriter = {
    set: (name, value, options) => {
      set[name] = { value, httpOnly: options.httpOnly };
    },
    delete: () => undefined,
  };
  return { set, writer };
}

describe('account deletion', () => {
  it('sends to /login with the Mexico City day of the deletion', () => {
    // 03:00 UTC on Jan 2 is still Jan 1 in Mexico City.
    assert.equal(
      deletedLoginPath('2027-01-02T03:00:00.000Z'),
      '/login?deleted=2027-01-01',
    );
  });

  it('only accepts a real day from the query', () => {
    assert.equal(deletedDay('2027-01-01'), '2027-01-01');
    assert.equal(deletedDay('<script>'), null);
    assert.equal(deletedDay(['2027-01-01']), null);
    assert.equal(deletedDay(undefined), null);
  });

  it('marks a sign-in that cancelled a deletion, readable by the browser', () => {
    const none = recorder();
    markAccountRestored(none.writer, false);
    markAccountRestored(none.writer, null);
    assert.deepEqual(none.set, {});

    const restored = recorder();
    markAccountRestored(restored.writer, true);
    assert.deepEqual(restored.set[ACCOUNT_RESTORED_COOKIE], {
      value: '1',
      httpOnly: false,
    });
  });

  it('finds the mark in document.cookie', () => {
    assert.ok(hasAccountRestoredMark(`a=1; ${ACCOUNT_RESTORED_COOKIE}=1`));
    assert.ok(!hasAccountRestoredMark('a=1'));
    assert.ok(!hasAccountRestoredMark(`x${ACCOUNT_RESTORED_COOKIE}=1`));
  });
});
