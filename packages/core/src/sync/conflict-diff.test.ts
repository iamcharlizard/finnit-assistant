import { strict as assert } from 'node:assert';
import { describe, it } from 'node:test';

import { conflictRows } from './conflict-diff';

describe('conflictRows', () => {
  it('lists only the sent fields that differ on the server, comparing like the API stores them', () => {
    const rows = conflictRows(
      {
        name: 'Netflix',
        amount: 219,
        startDate: '2026-11-05',
        notes: '',
        categoryId: 'c1',
        unknown: 1,
      },
      {
        name: 'Netflix Premium',
        amount: '219.00',
        startDate: '2026-11-05T00:00:00.000Z',
        notes: null,
        categoryId: 'c2',
      },
    );
    assert.deepEqual(
      rows.map((r) => r.field),
      ['name', 'categoryId'],
    );
  });

  it('has nothing to compare against a deleted row', () => {
    assert.deepEqual(conflictRows({ name: 'x' }, null), []);
  });
});
