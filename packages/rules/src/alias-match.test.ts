import { strict as assert } from 'node:assert';
import { describe, it } from 'node:test';

import { aliasMatches, pickAlias } from './alias-match';

describe('alias matching', () => {
  it('compares like the API: no case, no accents, single spaces', () => {
    assert.equal(aliasMatches('contains', 'PAGO  CAFÉ   Punta', 'cafe punta'), true);
    assert.equal(aliasMatches('starts_with', ' Oxxo Gas 123', 'OXXO'), true);
    assert.equal(aliasMatches('starts_with', 'Gas Oxxo', 'oxxo'), false);
    assert.equal(aliasMatches('exact', 'Netflix.com ', 'NETFLIX.COM'), true);
    // LIKE wildcards are literal.
    assert.equal(aliasMatches('contains', 'ABC', 'A%C'), false);
    assert.equal(aliasMatches('regex', 'SPEI ENVIADO A MAMÁ', '^spei .*mama$'), true);
    assert.equal(aliasMatches('regex', 'x', '('), false);
  });

  it('picks the protected rule first, then priority, then the newest', () => {
    const base = { matchType: 'contains', active: true, isProtected: false, priority: 0, createdAt: '2026-01-01' };
    const aliases = [
      { ...base, id: 'old', pattern: 'uber' },
      { ...base, id: 'new', pattern: 'uber', createdAt: '2026-02-01' },
      { ...base, id: 'high', pattern: 'uber eats', priority: 5 },
      { ...base, id: 'off', pattern: 'uber', priority: 9, active: false },
    ];
    assert.equal(pickAlias(aliases, 'UBER EATS MX')?.id, 'high');
    assert.equal(pickAlias(aliases, 'UBER TRIP')?.id, 'new');
    assert.equal(pickAlias([...aliases, { ...base, id: 'pin', pattern: 'uber', isProtected: true }], 'UBER EATS')?.id, 'pin');
    assert.equal(pickAlias(aliases, 'DIDI'), null);
  });
});
