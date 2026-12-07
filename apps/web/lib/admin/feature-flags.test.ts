import { strict as assert } from 'node:assert';
import { describe, it } from 'node:test';

import {
  flagInputOf,
  isValidMinAppVersion,
  sameFlagInput,
  type FeatureFlag,
} from './feature-flags';

const flag: FeatureFlag = {
  key: 'advisor',
  description: 'AI financial advisor chat',
  mode: 'users',
  platforms: ['web', 'ios'],
  minAppVersion: null,
  users: [],
  updatedAt: '2026-12-01T00:00:00.000Z',
};

describe('feature flag helpers', () => {
  it('accepts the versions the API accepts', () => {
    for (const ok of ['', ' ', '2', '2.4', '2.4.1']) {
      assert.ok(isValidMinAppVersion(ok), ok);
    }
    for (const bad of ['v2', '2.x', '2.4.1.0', '2.4-beta']) {
      assert.ok(!isValidMinAppVersion(bad), bad);
    }
  });

  it('compares drafts ignoring the platforms order', () => {
    const saved = flagInputOf(flag);
    assert.ok(sameFlagInput(saved, { ...saved, platforms: ['ios', 'web'] }));
    assert.ok(!sameFlagInput(saved, { ...saved, minAppVersion: '2.4' }));
    assert.ok(!sameFlagInput(saved, { ...saved, mode: 'everyone' }));
  });
});
