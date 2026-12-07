import { strict as assert } from 'node:assert';
import { describe, it } from 'node:test';

import type { AdvisorFormatContext } from '../advisor/format';
import { testLocalizer } from '../i18n/testing';
import {
  buildHealthCard,
  healthLevelOf,
  type ApiFinancialHealth,
} from './view';

const ctx: AdvisorFormatContext = {
  localizer: testLocalizer('es'),
  hideAmounts: false,
  privacyLocked: false,
  today: '2026-12-07',
};

const api: ApiFinancialHealth = {
  score: 61.6,
  level: 'stable',
  confidence: 'normal',
  currency: 'MXN',
  computedAt: '2026-12-07T12:00:00Z',
  factors: [
    {
      key: 'savingsRate',
      value: { kind: 'percent', value: 6 },
      score: 40,
      weight: 20,
      status: 'fair',
      lever: { target: { kind: 'percent', value: 10 }, points: 6.4 },
    },
    {
      key: 'emergencyFund',
      value: { kind: 'number', value: 1.5, unit: 'months' },
      score: 30,
      weight: 20,
      status: 'poor',
      lever: {
        target: { kind: 'number', value: 3, unit: 'months' },
        points: 9,
      },
    },
    {
      key: 'budgetAdherence',
      value: null,
      score: 0,
      weight: 0,
      status: 'missing',
    },
    {
      key: 'cashCrunch',
      value: { kind: 'money', amount: 2000, currency: 'MXN' },
      score: 100,
      weight: 10,
      status: 'good',
    },
  ],
};

describe('financial health card', () => {
  it('builds the Inicio card', () => {
    const card = buildHealthCard(api, ctx);
    assert.equal(card.percentage, 62);
    assert.equal(card.label, 'Salud financiera');
    assert.equal(card.rating, 'Estable');
    assert.equal(card.tone, 'neutral');
    assert.equal(card.lowConfidence, false);
    assert.equal(
      card.caption,
      'Vas bien; hay un par de cosas que puedes mejorar.',
    );
    assert.deepEqual(
      card.factors.map((f) => [
        f.name,
        f.value,
        f.statusLabel,
        f.tone,
        f.weight,
        f.hint,
      ]),
      [
        [
          'Tasa de ahorro',
          '6%',
          'Regular',
          'warning',
          '20%',
          'Llegar a 10% sumaría 6 puntos',
        ],
        [
          'Fondo de emergencia',
          '1.5 meses',
          'Mal',
          'negative',
          '20%',
          'Llegar a 3 meses sumaría 9 puntos',
        ],
        ['Presupuestos', 'Sin datos', 'Sin datos', 'neutral', '0%', null],
        [
          'Saldo de los próximos días',
          '$2,000.00',
          'Bien',
          'positive',
          '10%',
          null,
        ],
      ],
    );
    assert.equal(card.topLever, 'Llegar a 3 meses sumaría 9 puntos');
  });

  it('hides amounts, flags low confidence, falls back on the score', () => {
    const card = buildHealthCard(
      { ...api, level: 'weird', score: 20, confidence: 'low' },
      { ...ctx, hideAmounts: true },
    );
    assert.equal(card.level, 'critical');
    assert.equal(card.rating, 'Crítica');
    assert.equal(card.lowConfidence, true);
    assert.match(card.caption, /dos meses/);
    assert.equal(card.factors[3]!.value, '$ ••••');
  });

  it('levels by score', () => {
    assert.deepEqual(
      [0, 34, 35, 49, 50, 64, 65, 79, 80, 100].map(healthLevelOf),
      [
        'critical',
        'critical',
        'fragile',
        'fragile',
        'stable',
        'stable',
        'healthy',
        'healthy',
        'solid',
        'solid',
      ],
    );
  });

  it('renders in English', () => {
    const card = buildHealthCard(api, {
      ...ctx,
      localizer: testLocalizer('en'),
    });
    assert.equal(card.rating, 'Stable');
    assert.equal(card.factors[0]!.hint, 'Reaching 10% would add 6 points');
  });
});
