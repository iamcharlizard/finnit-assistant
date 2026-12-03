import { strict as assert } from 'node:assert';
import { describe, it } from 'node:test';

import { LIGHT_TEXT } from '@finnit/core/format/color';
import { customCardColors } from '@finnit/core/ui/bank-card';

describe('customCardColors', () => {
  it('ignores a missing or invalid primary color', () => {
    assert.equal(customCardColors(), undefined);
    assert.equal(customCardColors('teal', '#000000'), undefined);
  });

  it('uses light text on a dark card', () => {
    const colors = customCardColors('#101030');
    assert.equal(colors?.textColor, LIGHT_TEXT);
    assert.equal(colors?.lightText, true);
    assert.equal(colors?.secondary, undefined);
  });

  it('keeps a valid second stop and drops an invalid one', () => {
    assert.ok(customCardColors('#101030', '#303050')?.secondary);
    assert.equal(customCardColors('#101030', 'nope')?.secondary, undefined);
  });
});
