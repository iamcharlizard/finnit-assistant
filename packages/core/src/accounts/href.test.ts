import { strict as assert } from 'node:assert';
import { describe, it } from 'node:test';

import { accountsHref } from './href';

describe('accountsHref', () => {
  it('lists the accounts with the chosen one, archived and day', () => {
    assert.equal(
      accountsHref({ account: 'a1', archived: true, day: '2026-11-03' }),
      '/accounts?account=a1&archived=1&day=2026-11-03',
    );
    assert.equal(accountsHref({ archived: false }), '/accounts');
  });

  it("opens the account's own page without the list's params", () => {
    assert.equal(
      accountsHref({
        account: 'a/1',
        archived: true,
        focused: true,
        tab: 'plans',
      }),
      '/accounts/a%2F1?tab=plans',
    );
  });
});
