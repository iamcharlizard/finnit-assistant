import { strict as assert } from 'node:assert';
import { describe, it } from 'node:test';

import { testLocalizer } from '../i18n/testing';
import { parseSavingsTarget, savingsGoalView } from './goal';

const { t } = testLocalizer('es');

describe('savings goal', () => {
  it('shows the suggested rate when the user has none', () => {
    const view = savingsGoalView(
      {
        targetPct: null,
        suggestedPct: 15,
        suggestedSource: 'step_up',
        currentPct: 11.6,
        currency: 'MXN',
      },
      t,
    );
    assert.equal(view.value, '15 % (sugerida)');
    assert.equal(view.custom, false);
    assert.equal(view.fieldText, '15');
    assert.match(view.description, /Hoy ahorras 12 %\.$/);
    assert.doesNotMatch(view.description, /Sugerida/);
  });

  it("shows the user's own target and the suggestion beside it", () => {
    const view = savingsGoalView(
      {
        targetPct: 25,
        suggestedPct: 15,
        suggestedSource: 'step_up',
        currentPct: null,
        currency: 'MXN',
      },
      t,
    );
    assert.equal(view.value, '25 %');
    assert.equal(view.custom, true);
    assert.match(view.description, /Sugerida: 15 %\./);
    assert.match(view.description, /Registra tus ingresos/);
  });

  it('accepts whole numbers from 1 to 80 only', () => {
    assert.deepEqual(parseSavingsTarget(' 20 ', t), { value: 20 });
    for (const text of ['', '0', '81', '12.5', 'x']) {
      assert.ok('error' in parseSavingsTarget(text, t), text);
    }
  });
});
