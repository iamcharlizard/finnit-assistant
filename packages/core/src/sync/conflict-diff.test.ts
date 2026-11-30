import { strict as assert } from 'node:assert';
import { describe, it } from 'node:test';

import { conflictRows, editedSince } from './conflict-diff';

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

  it('says a row only moved by derived fields (a balance) when no edited field changed', () => {
    const before = { name: 'Nómina', archived: false, includeInTotal: true, balanceCurrent: 100 };
    assert.deepEqual(editedSince('Account', before, { name: 'Nómina', archived: false, includeInTotal: true, balanceCurrent: '250.5' }), []);
    assert.deepEqual(editedSince('Account', before, { name: 'Ahorro', archived: false, includeInTotal: true, balanceCurrent: 100 }), ['name']);
    // Dates as ISO and numbers as strings compare by value.
    assert.deepEqual(editedSince('Goal', { targetAmount: 500, dueDate: '2026-12-01T00:00:00.000Z' }, { targetAmount: '500', dueDate: '2026-12-01T00:00:00.000Z', currentAmount: 90 }), []);
  });
});
