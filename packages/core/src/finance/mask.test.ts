import { strict as assert } from 'node:assert';
import { describe, it } from 'node:test';

import {
  MASKED_AMOUNT,
  maskMoneyLabel,
  maskMoneyText,
  maskRowLabels,
} from './mask';
import { formatMoney } from './money';

const m = MASKED_AMOUNT;

describe('maskMoneyText', () => {
  it('masks every amount formatMoney writes, with its sign', () => {
    assert.equal(maskMoneyText(formatMoney(1234.56, 'MXN', 'es')), m);
    assert.equal(maskMoneyText(formatMoney(-80, 'USD', 'en')), m);
    assert.equal(
      maskMoneyText(formatMoney(12, 'EUR', 'es', { sign: 'always' })),
      m,
    );
    assert.equal(maskMoneyText(formatMoney(12, 'CAD', 'es')), m);
  });

  it('masks the amounts inside a label and keeps the rest', () => {
    assert.equal(
      maskMoneyText('Pagado $300.00 de $1,000.00'),
      `Pagado ${m} de ${m}`,
    );
    assert.equal(maskMoneyText('15 nov · $1,234.56'), `15 nov · ${m}`);
    assert.equal(maskMoneyText('≈ $219.00 al mes'), `≈ ${m} al mes`);
  });

  it('masks short chart amounts', () => {
    assert.equal(maskMoneyText('$12k'), m);
    assert.equal(maskMoneyText('-$1.3M'), m);
  });

  it('keeps dates, counts, percentages and words', () => {
    for (const text of ['12 MSI', 'MSI 12', '45%', '3 de 12', 'Mar 27']) {
      assert.equal(maskMoneyText(text), text);
    }
    assert.equal(maskMoneyText(m), m);
  });

  it('keeps null and undefined', () => {
    assert.equal(maskMoneyLabel(null), null);
    assert.equal(maskMoneyLabel(undefined), undefined);
    assert.equal(maskMoneyLabel('$5.00'), m);
  });
});

describe('maskRowLabels', () => {
  it('masks its own texts and leaves numbers and nested objects whole', () => {
    const raw = { name: 'Préstamo $500.00', amount: 500 };
    const row = {
      id: 'a',
      label: 'Falta $500.00',
      value: 500,
      note: null,
      raw,
    };
    const masked = maskRowLabels(row);
    assert.deepEqual(masked, { ...row, label: `Falta ${m}` });
    assert.equal(masked.raw, raw);
    assert.equal(row.label, 'Falta $500.00');
  });
});
