import { strict as assert } from 'node:assert';
import { describe, it } from 'node:test';

import { initialCategoryForm, shownCategoryIcon } from './form';

describe('category form', () => {
  it('starts a new category from the defaults', () => {
    assert.deepEqual(
      initialCategoryForm(null, { kind: 'income', parentId: 'p' }),
      {
        name: '',
        kind: 'income',
        parentId: 'p',
        icon: '',
        excludeFromTotals: false,
      },
    );
  });

  it('prefers the picked icon, then the name, then the parent', () => {
    assert.equal(shownCategoryIcon('coffee', 'x', null), 'coffee');
    assert.equal(shownCategoryIcon('', 'zzqx', 'coffee'), 'coffee');
    assert.equal(shownCategoryIcon('', 'zzqx', 'nope'), 'other');
  });
});
