import { strict as assert } from 'node:assert';
import { describe, it } from 'node:test';

import { expenseDialogStart } from './dialog-start';

describe('expenseDialogStart', () => {
  it('starts a new expense on today in the default currency', () => {
    const start = expenseDialogStart({ mode: 'create' }, 'USD', '2026-12-03');
    assert.deepEqual(start.target, { mode: 'create' });
    assert.equal(start.form.currency, 'USD');
    assert.equal(start.form.startDate, '2026-12-03');
  });
});
