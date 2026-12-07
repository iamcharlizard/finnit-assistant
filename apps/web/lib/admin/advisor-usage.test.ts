import { strict as assert } from 'node:assert';
import { describe, it } from 'node:test';

import {
  advisorUsageRows,
  formatCount,
  usageMonthOptions,
} from './advisor-usage';

describe('usageMonthOptions', () => {
  it('lists the current month in Mexico City and the 11 before it', () => {
    // Dec 1, 05:00 UTC is still Nov 30 in Mexico City.
    const options = usageMonthOptions('es', new Date('2026-12-01T05:00:00Z'));
    assert.equal(options.length, 12);
    assert.deepEqual(options[0], { value: '2026-11', label: 'Noviembre 2026' });
    assert.equal(options[11]?.value, '2025-12');
  });
});

describe('advisorUsageRows', () => {
  it('adds up the tokens, formats the last use and fills blanks', () => {
    const rows = advisorUsageRows([
      {
        node: {
          userId: 'u1',
          name: 'Ada',
          email: 'ada@example.com',
          messages: 3,
          calls: 5,
          inputTokens: 1200,
          outputTokens: 300,
          lastUsedAt: '2026-11-20T18:05:00.000Z',
        },
      },
      {
        node: {
          userId: 'u2',
          name: '',
          email: '',
          messages: 1,
          calls: 0,
          inputTokens: 0,
          outputTokens: 0,
          lastUsedAt: null,
        },
      },
    ]);
    assert.equal(rows[0]?.tokens, 1500);
    assert.equal(rows[0]?.lastUsed, '2026-11-20 12:05');
    assert.equal(rows[1]?.user, 'u2');
    assert.equal(rows[1]?.lastUsed, '—');
  });
});

describe('formatCount', () => {
  it('groups digits', () => {
    assert.equal(formatCount(1234567), '1,234,567');
    assert.equal(formatCount(12), '12');
  });
});
