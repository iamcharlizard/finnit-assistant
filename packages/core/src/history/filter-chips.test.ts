import { strict as assert } from 'node:assert';
import { describe, it } from 'node:test';

import { testLocalizer } from '../i18n/testing';
import { historyFilterChips } from './filter-chips';

const { t } = testLocalizer('en');
const options = {
  types: [
    { value: 'income', label: 'Income' },
    { value: 'expense', label: 'Expense' },
  ],
  statuses: [],
  accounts: [
    { value: 'a1', label: 'Nu' },
    { value: 'a2', label: 'BBVA' },
  ],
  categories: [],
};
const labels = {
  type: 'Type',
  status: 'Status',
  accounts: 'Accounts',
  categories: 'Categories',
  dates: null,
  alias: 'Name: Netflix',
};

describe('the history’s filter chips', () => {
  it('has none without filters', () => {
    assert.deepEqual(historyFilterChips({ period: 'all' }, options, labels, '2026-12-03', t), []);
  });

  it('removes each group on its own, the dates back to this month', () => {
    const filters = {
      period: 'all' as const,
      from: '2026-10-01',
      accountIds: ['a1'],
      types: ['expense' as const],
      aliasId: 'x',
    };
    const chips = historyFilterChips(filters, options, { ...labels, dates: '1 Oct – …' }, '2026-12-03', t);
    assert.deepEqual(
      chips.map((chip) => chip.key),
      ['type', 'accounts', 'dates', 'alias'],
    );
    assert.equal(chips[1]!.next.accountIds, undefined);
    assert.deepEqual(chips[1]!.next.types, ['expense']);
    assert.equal(chips[2]!.next.from, undefined);
    assert.notEqual(chips[2]!.next.period, 'all');
    assert.equal(chips[3]!.label, 'Name: Netflix');
  });
});
