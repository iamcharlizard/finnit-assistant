import { strict as assert } from 'node:assert';
import { describe, it } from 'node:test';

import {
  parseCompactTransfers,
  parseShowSyncMode,
  serializeSwitch,
} from './display';

describe('display preferences', () => {
  it('compact transfers is off unless turned on', () => {
    assert.equal(parseCompactTransfers(undefined), false);
    assert.equal(parseCompactTransfers(null), false);
    assert.equal(parseCompactTransfers('0'), false);
    assert.equal(parseCompactTransfers('1'), true);
  });

  it('the sync mode shows unless turned off', () => {
    assert.equal(parseShowSyncMode(undefined), true);
    assert.equal(parseShowSyncMode('garbage'), true);
    assert.equal(parseShowSyncMode('1'), true);
    assert.equal(parseShowSyncMode('0'), false);
  });

  it('round-trips through the stored value', () => {
    assert.equal(parseCompactTransfers(serializeSwitch(true)), true);
    assert.equal(parseShowSyncMode(serializeSwitch(false)), false);
  });
});
