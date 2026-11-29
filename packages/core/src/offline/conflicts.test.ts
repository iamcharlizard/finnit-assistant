import { strict as assert } from 'node:assert';
import { describe, it } from 'node:test';

import { conflictFields, conflictKind } from './conflicts';
import type { Conflict } from './types';

const conflict = (patch: Partial<Conflict>): Conflict => ({
  opId: 'op',
  entity: 'Transaction',
  entityId: 'tx',
  base: { notes: 'a', amount: 10, balanceEffect: -10 },
  mine: { notes: 'phone', amount: 10, balanceEffect: -10 },
  server: { notes: 'web', amount: 12, balanceEffect: -12 },
  serverVersion: 3,
  mineWrittenAt: '2026-11-29T10:00:00Z',
  serverWrittenAt: '2026-11-29T10:05:00Z',
  createdAt: '2026-11-29T10:06:00Z',
  ...patch,
});

describe('offline conflicts', () => {
  it('lists the user fields that differ (never derived ones like the balance effect)', () => {
    assert.equal(conflictKind(conflict({})), 'edited-both');
    assert.deepEqual(conflictFields(conflict({})), [
      { field: 'amount', mine: 10, server: 12 },
      { field: 'notes', mine: 'phone', server: 'web' },
    ]);
  });

  it('shows what was edited when the other side deleted it', () => {
    const deleted = conflict({ server: null });
    assert.equal(conflictKind(deleted), 'deleted-there');
    assert.deepEqual(conflictFields(deleted), [{ field: 'notes', mine: 'phone', server: null }]);
    assert.equal(conflictKind(conflict({ mine: null })), 'deleted-here');
  });
});
