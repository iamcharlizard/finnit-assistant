import { strict as assert } from 'node:assert';
import { describe, it } from 'node:test';

import {
  aliasCategoryFor,
  entryPaymentMatch,
  favouriteCategory,
  mostUsedAccount,
  sameMerchant,
} from './entry-suggestion';
import type { CandidateOccurrence } from './statement-matching';

const day = (d: string) => new Date(`${d}T00:00:00.000Z`);

describe('sameMerchant', () => {
  const texts = ['NETFLIX.COM', 'Netflix', 'OXXO GAS 123', 'Uber Eats'];
  const own = (t: string) => t;

  it('keeps the same merchant key first', () => {
    assert.deepEqual(sameMerchant(texts, 'netflix', own), ['Netflix']);
  });

  it('falls back to merchants that start with a long enough key', () => {
    assert.deepEqual(sameMerchant(texts, 'Uber', own), ['Uber Eats']);
    assert.deepEqual(sameMerchant(texts, 'Oxx', own), []);
  });

  it('ignores names too short to be a merchant', () => {
    assert.deepEqual(sameMerchant(texts, 'ab', own), []);
  });
});

describe('favouriteCategory', () => {
  it('takes the only category or the clear favourite', () => {
    assert.equal(favouriteCategory(['a']), 'a');
    assert.equal(favouriteCategory(['a', 'a', 'b']), 'a');
  });

  it('gives none on a tie or without a clear favourite', () => {
    assert.equal(favouriteCategory(['a', 'b']), null);
    assert.equal(favouriteCategory(['a', 'a', 'b', 'b', 'c']), null);
    assert.equal(favouriteCategory([]), null);
  });
});

describe('mostUsedAccount', () => {
  it('picks the most used open account, the last used on a tie', () => {
    const open = new Set(['card', 'cash']);
    assert.equal(
      mostUsedAccount(
        [
          { accountId: 'card', date: '2026-11-01' },
          { accountId: 'cash', date: '2026-11-20' },
          { accountId: 'closed', date: '2026-11-21' },
          { accountId: 'closed', date: '2026-11-22' },
          { accountId: 'closed', date: '2026-11-23' },
        ],
        open,
      ),
      'cash',
    );
    assert.equal(mostUsedAccount([], open), null);
  });
});

describe('aliasCategoryFor', () => {
  const alias = (patch: Record<string, unknown>) => ({
    id: 'a1',
    matchType: 'contains',
    pattern: 'NETFLIX',
    active: true,
    isProtected: false,
    priority: 0,
    createdAt: '2026-01-01T00:00:00.000Z',
    categoryId: 'streaming',
    displayName: 'Netflix',
    ...patch,
  });

  it('matches the pattern, then the shown name', () => {
    assert.equal(aliasCategoryFor([alias({})], 'netflix mensual'), 'streaming');
    assert.equal(aliasCategoryFor([alias({ pattern: 'NFLX*', matchType: 'regex' })], 'Netflix'), 'streaming');
    assert.equal(aliasCategoryFor([alias({ active: false })], 'Netflix'), null);
  });
});

describe('entryPaymentMatch', () => {
  const netflix: CandidateOccurrence = {
    id: 'o-netflix',
    dueDate: day('2026-12-09'),
    expectedAmount: 219,
    expenseName: 'Netflix',
    merchantPattern: 'NETFLIX.COM',
    isVariableAmount: false,
  };
  const rent: CandidateOccurrence = {
    id: 'o-rent',
    dueDate: day('2026-12-01'),
    expectedAmount: 12_000,
    expenseName: 'Renta',
    merchantPattern: null,
    isVariableAmount: false,
  };

  it('finds the payment by its name near the date, without an amount', () => {
    assert.equal(entryPaymentMatch({ date: day('2026-12-06'), amount: null, text: 'Netflix' }, [netflix, rent]), 'o-netflix');
    assert.equal(entryPaymentMatch({ date: day('2026-12-30'), amount: null, text: 'Netflix' }, [netflix]), null);
  });

  it('checks the amount when there is one', () => {
    assert.equal(entryPaymentMatch({ date: day('2026-12-06'), amount: 219, text: 'Netflix' }, [netflix]), 'o-netflix');
    assert.equal(entryPaymentMatch({ date: day('2026-12-06'), amount: 2_000, text: 'Netflix' }, [netflix]), null);
  });

  it('needs the name in the text', () => {
    assert.equal(entryPaymentMatch({ date: day('2026-12-06'), amount: null, text: 'Spotify' }, [netflix, rent]), null);
  });
});
