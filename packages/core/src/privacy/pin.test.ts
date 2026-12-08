import { strict as assert } from 'node:assert';
import { describe, it } from 'node:test';

import { isPinResetLinkInvalid, isValidPin, pinInput } from './pin';

describe('privacy PIN', () => {
  it('takes 4 to 8 digits', () => {
    assert.equal(isValidPin('1234'), true);
    assert.equal(isValidPin('12345678'), true);
    assert.equal(isValidPin('123'), false);
    assert.equal(isValidPin('12a4'), false);
    assert.equal(pinInput('12-34 5678 9'), '12345678');
  });

  it('recognizes a used or expired reset link', () => {
    assert.equal(
      isPinResetLinkInvalid(
        new Error('This link is no longer valid; ask for a new one'),
      ),
      true,
    );
    assert.equal(isPinResetLinkInvalid(new Error('Wrong PIN')), false);
  });
});
