import { strict as assert } from 'node:assert';
import { describe, it } from 'node:test';

import { testLocalizer } from '../i18n/testing';
import {
  formatNumber,
  formatValue,
  labelText,
  type AdvisorFormatContext,
} from './format';

const es: AdvisorFormatContext = {
  localizer: testLocalizer('es'),
  hideAmounts: false,
  privacyLocked: false,
  today: '2026-12-07',
};
const en: AdvisorFormatContext = { ...es, localizer: testLocalizer('en') };

describe('advisor format', () => {
  it('formats money, masked when hidden or private and locked', () => {
    const money = { kind: 'money', amount: -1234.5, currency: 'MXN' } as const;
    assert.equal(formatValue(money, es), '-$1,234.50');
    assert.equal(
      formatValue(money, es, { sign: 'always', wholeUnits: true }),
      '-$1,235',
    );
    assert.equal(formatValue(money, { ...es, hideAmounts: true }), '$ ••••');
    assert.equal(
      formatValue({ ...money, private: true }, { ...es, privacyLocked: true }),
      '$ ••••',
    );
    assert.equal(
      formatValue(money, { ...es, privacyLocked: true }),
      '-$1,234.50',
    );
  });

  it('formats percents and numbers with units', () => {
    assert.equal(formatValue({ kind: 'percent', value: 12.345 }, es), '12.3%');
    assert.equal(
      formatValue({ kind: 'percent', value: 5 }, es, { sign: 'always' }),
      '+5%',
    );
    assert.equal(
      formatValue({ kind: 'number', value: 1, unit: 'months' }, es),
      '1 mes',
    );
    assert.equal(
      formatValue({ kind: 'number', value: 2.5, unit: 'months' }, es),
      '2.5 meses',
    );
    assert.equal(
      formatValue({ kind: 'number', value: 3, unit: 'days' }, en),
      '3 days',
    );
    assert.equal(
      formatValue({ kind: 'number', value: 12000, unit: 'count' }, es),
      '12,000',
    );
    assert.equal(
      formatValue({ kind: 'number', value: 7, unit: 'points' }, es),
      '7 puntos',
    );
    assert.equal(
      formatValue({ kind: 'number', value: 17.84526, unit: 'mxnPerUsd' }, es),
      '17.8453 pesos por dólar',
    );
    assert.equal(formatNumber(-0.04), '0');
  });

  it('formats days and months', () => {
    assert.equal(
      formatValue({ kind: 'date', value: '2026-12-24' }, es),
      '24 de diciembre',
    );
    assert.equal(
      formatValue({ kind: 'date', value: '2027-01-15' }, en),
      'January 15, 2027',
    );
    assert.equal(
      formatValue({ kind: 'date', value: '2026-10' }, es),
      'Octubre 2026',
    );
    assert.equal(
      formatValue({ kind: 'date', value: '2026-10' }, es, { shortDate: true }),
      'Oct 26',
    );
  });

  it('formats labels: keys with values, names, unknown keys', () => {
    const { localizer } = es;
    assert.equal(
      labelText(
        {
          key: 'advisor.actions.summaries.pause_recurring',
          values: { name: 'Netflix' },
        },
        localizer,
      ),
      'Pausar Netflix',
    );
    assert.equal(labelText({ text: 'Oxxo' }, localizer), 'Oxxo');
    assert.equal(labelText({ key: 'advisor.nope.missing' }, localizer), '');
    assert.equal(labelText(undefined, localizer), '');
    assert.equal(
      formatValue({ kind: 'text', label: { key: 'advisor.values.other' } }, es),
      'Otros',
    );
    assert.equal(formatValue(null, es), '—');
  });
});
