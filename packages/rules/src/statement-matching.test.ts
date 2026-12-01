import { strict as assert } from 'node:assert';
import { describe, it } from 'node:test';

import {
  doubtfulOccurrenceMatches,
  type CandidateOccurrence,
} from './statement-matching';

const day = (d: string) => new Date(`${d}T00:00:00.000Z`);
const netflix: CandidateOccurrence = {
  id: 'o-netflix',
  dueDate: day('2026-12-05'),
  expectedAmount: 219,
  expenseName: 'Netflix',
  merchantPattern: null,
  isVariableAmount: false,
};
const spotify: CandidateOccurrence = {
  id: 'o-spotify',
  dueDate: day('2026-12-08'),
  expectedAmount: 290,
  expenseName: 'Spotify',
  merchantPattern: 'SPOTIFY',
  isVariableAmount: false,
  originalCurrency: 'USD',
};

describe('doubtfulOccurrenceMatches', () => {
  it('asks about a price change and a charge in another currency, not a clear match', () => {
    const found = doubtfulOccurrenceMatches(
      [
        {
          id: 't-clear',
          date: day('2026-12-05'),
          amount: 219,
          text: 'NETFLIX.COM',
        },
        {
          id: 't-usd',
          date: day('2026-12-09'),
          amount: 318.4,
          text: 'SPOTIFY P2D3',
        },
      ],
      [netflix, spotify],
    );
    assert.deepEqual(found, [
      { transactionId: 't-usd', occurrenceId: 'o-spotify', reason: 'currency' },
    ]);
    const raised = doubtfulOccurrenceMatches(
      [
        {
          id: 't-raise',
          date: day('2026-12-06'),
          amount: 279,
          text: 'Netflix',
        },
      ],
      [netflix],
    );
    assert.deepEqual(raised, [
      { transactionId: 't-raise', occurrenceId: 'o-netflix', reason: 'amount' },
    ]);
  });

  it('leaves out other names, far dates and amounts too far off', () => {
    assert.deepEqual(
      doubtfulOccurrenceMatches(
        [
          { id: 'a', date: day('2026-12-05'), amount: 219, text: 'OXXO' },
          { id: 'b', date: day('2026-12-30'), amount: 250, text: 'Netflix' },
          { id: 'c', date: day('2026-12-05'), amount: 900, text: 'Netflix' },
        ],
        [netflix],
      ),
      [],
    );
  });

  it('asks about a clear match too for an expense made by hand', () => {
    assert.deepEqual(
      doubtfulOccurrenceMatches(
        [{ id: 't', date: day('2026-12-04'), amount: 219, text: 'Netflix' }],
        [netflix],
        { includeClear: true },
      ),
      [{ transactionId: 't', occurrenceId: 'o-netflix', reason: 'fits' }],
    );
  });
});
