import { strict as assert } from 'node:assert';
import { describe, it } from 'node:test';

import { conflictValueText } from './conflict-values';

const context = {
  names: { acc1: 'Nu' },
  currency: 'MXN',
  locale: 'en' as const,
  labels: {
    none: '—',
    yes: 'Yes',
    no: 'No',
    objectFields: (count: number) => `${count} fields`,
  },
};

describe('a conflict’s values in words', () => {
  it('shows empty values, yes/no and references by name', () => {
    assert.equal(conflictValueText('notes', '', context), '—');
    assert.equal(conflictValueText('archived', true, context), 'Yes');
    assert.equal(conflictValueText('accountId', 'acc1', context), 'Nu');
    assert.equal(conflictValueText('accountId', 'gone', context), '—');
  });

  it('shows money in the row’s currency and objects by their size', () => {
    assert.match(conflictValueText('amount', '1250.5', context), /1,250\.50/);
    assert.equal(conflictValueText('meta', { a: 1, b: 2 }, context), '2 fields');
  });

  it('shows a day stored at midnight UTC as that day', () => {
    assert.match(conflictValueText('txnDate', '2026-11-29T00:00:00.000Z', context), /29/);
  });
});
