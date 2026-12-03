import { strict as assert } from 'node:assert';
import { describe, it } from 'node:test';

import { clearFieldErrors } from './form-errors';

describe('clearFieldErrors', () => {
  it('drops the errors of the changed fields only', () => {
    const errors = { name: 'required', amount: 'invalid' };
    assert.deepEqual(clearFieldErrors(errors, { name: 'x' }), {
      amount: 'invalid',
    });
    assert.deepEqual(errors, { name: 'required', amount: 'invalid' });
  });

  it('drops the extra keys that depend on them', () => {
    const errors: { startDate?: string; dueDate?: string } = {
      dueDate: 'beforeStart',
    };
    assert.deepEqual(
      clearFieldErrors(errors, { startDate: '2026-12-01' }, ['dueDate']),
      {},
    );
  });
});
