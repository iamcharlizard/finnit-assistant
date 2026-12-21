import { strict as assert } from 'node:assert';
import { describe, it } from 'node:test';

import { testLocalizer } from '../i18n/testing';
import type {
  ActionBlock,
  BarsBlock,
  ComparisonBlock,
  DonutBlock,
  HealthBlock,
  KpisBlock,
  LineBlock,
  QuestionBlock,
  TableBlock,
} from './blocks';
import {
  actionView,
  barsView,
  blockView,
  comparisonView,
  donutView,
  kpisView,
  lineView,
  questionView,
  tableView,
  userMessageText,
  type BlockViewContext,
} from './view';

const ctx: BlockViewContext = {
  localizer: testLocalizer('es'),
  hideAmounts: false,
  privacyLocked: false,
  today: '2026-12-07',
};
const mxn = (amount: number) =>
  ({ kind: 'money', amount, currency: 'MXN' }) as const;

describe('advisor block views', () => {
  it('kpis', () => {
    const block: KpisBlock = {
      id: 'b1',
      kind: 'kpis',
      title: { key: 'advisor.blocks.titles.cashFlow' },
      items: [
        {
          label: { key: 'advisor.blocks.metrics.income' },
          value: mxn(30000),
          tone: 'positive',
        },
        {
          label: { key: 'advisor.blocks.metrics.savingsRate' },
          value: { kind: 'percent', value: 10 },
          hint: { key: 'advisor.blocks.notes.estimate' },
        },
      ],
    };
    assert.deepEqual(kpisView(block, ctx), {
      id: 'b1',
      title: 'Ingresos y gastos',
      note: null,
      simulated: null,
      expandable: false,
      kind: 'kpis',
      items: [
        { label: 'Ingresos', value: '$30,000.00', tone: 'positive' },
        {
          label: 'Tasa de ahorro',
          value: '10%',
          hint: 'Es una estimación con tus datos actuales.',
        },
      ],
    });
  });

  it('marks blocks with simulated figures', () => {
    const block: KpisBlock = {
      id: 'b2',
      kind: 'kpis',
      simulated: true,
      items: [],
    };
    assert.equal(kpisView(block, ctx).simulated, 'Simulación');
  });

  it('table: inline cut to 5 rows with "Ver todo", full shows all', () => {
    const block: TableBlock = {
      id: 'b2',
      kind: 'table',
      columns: [
        { key: 'name', label: { key: 'advisor.blocks.columns.name' } },
        { key: 'monthly', label: { key: 'advisor.blocks.columns.monthly' } },
      ],
      rows: Array.from({ length: 7 }, (_, i) => ({
        id: `r${i}`,
        cells: {
          name: { kind: 'text', label: { text: `Pago ${i}` } },
          monthly: mxn(100 * i),
        },
      })),
      totals: { monthly: mxn(2100) },
    };
    const inline = tableView(block, ctx);
    assert.deepEqual(inline.columns, [
      { key: 'name', label: 'Nombre', align: 'left' },
      { key: 'monthly', label: 'Al mes', align: 'right' },
    ]);
    assert.equal(inline.maxRows, 5);
    assert.equal(inline.hiddenRows, 2);
    assert.equal(inline.seeAllLabel, 'Ver todo (7)');
    assert.deepEqual(inline.rows[1]!.cells, {
      name: 'Pago 1',
      monthly: '$100.00',
    });
    assert.deepEqual(inline.totals, { name: '—', monthly: '$2,100.00' });
    const full = tableView(block, { ...ctx, variant: 'full' });
    assert.equal(full.maxRows, undefined);
    assert.equal(full.hiddenRows, 0);
    assert.equal(full.seeAllLabel, null);
  });

  it('bars: series colors in order, money axis masked when hidden', () => {
    const block: BarsBlock = {
      id: 'b3',
      kind: 'bars',
      unit: 'money',
      currency: 'MXN',
      stacked: true,
      series: [
        { key: 'income', label: { key: 'advisor.blocks.series.income' } },
        { key: 'expenses', label: { key: 'advisor.blocks.series.expenses' } },
      ],
      points: [
        {
          key: '2026-11',
          label: { text: 'Nov' },
          values: { income: 10, expenses: 5 },
        },
      ],
    };
    const view = barsView(block, ctx);
    assert.deepEqual(
      view.series.map((s) => [s.label, s.color]),
      [
        ['Ingresos', 'var(--chart-1)'],
        ['Gastos', 'var(--chart-2)'],
      ],
    );
    assert.equal(view.formatY(1234.4), '$1,234');
    assert.equal(view.masked, false);
    const hidden = barsView(block, { ...ctx, hideAmounts: true });
    assert.equal(hidden.formatY(1234), '$ ••••');
    assert.equal(hidden.masked, true);
  });

  it('line: x labels, markers, zero line', () => {
    const block: LineBlock = {
      id: 'b4',
      kind: 'line',
      unit: 'money',
      currency: 'MXN',
      zeroLine: true,
      series: [
        {
          key: 'balance',
          label: { key: 'advisor.blocks.series.balance' },
          points: [{ x: '2026-12-10', y: 5 }],
        },
      ],
      markers: [
        { x: '2026-12-15', label: { key: 'advisor.blocks.markers.income' } },
      ],
    };
    const view = lineView(block, ctx);
    assert.equal(view.formatX('2026-12-10'), '10 dic');
    assert.equal(view.formatX('2027-02'), 'Feb 27');
    assert.deepEqual(view.markers, [{ x: '2026-12-15', label: 'Ingreso' }]);
    assert.equal(view.zeroLine, true);
    assert.equal(view.expandable, true);
  });

  it('donut: pie slices with "Otros" past six', () => {
    const block: DonutBlock = {
      id: 'b5',
      kind: 'donut',
      currency: 'MXN',
      slices: Array.from({ length: 8 }, (_, i) => ({
        key: `c${i}`,
        label: { text: `Cat ${i}` },
        value: (i + 1) * 100,
      })),
    };
    const view = donutView(block, ctx);
    assert.equal(view.slices.length, 6);
    assert.equal(view.slices[0]!.label, 'Cat 7');
    assert.equal(view.slices[5]!.label, 'Otros');
    assert.equal(view.slices[5]!.color, 'var(--chart-6)');
    assert.equal(view.total, '$3,600.00');
    assert.equal(
      donutView(block, { ...ctx, hideAmounts: true }).slices[0]!.amount,
      '$ ••••',
    );
  });

  it('comparison: change, direction, tone and verdict', () => {
    const block: ComparisonBlock = {
      id: 'b6',
      kind: 'comparison',
      beforeLabel: { key: 'advisor.blocks.compare.now' },
      afterLabel: { key: 'advisor.blocks.compare.withPurchase' },
      rows: [
        {
          key: 'free',
          label: { key: 'advisor.blocks.metrics.monthlyFree' },
          before: mxn(5000),
          after: mxn(3000),
          better: 'higher',
        },
        {
          key: 'rate',
          label: { key: 'advisor.blocks.metrics.savingsRate' },
          before: { kind: 'percent', value: 10 },
          after: { kind: 'percent', value: 12.5 },
          better: 'higher',
        },
        {
          key: 'debt',
          label: { key: 'advisor.blocks.metrics.debtToIncome' },
          before: { kind: 'percent', value: 30 },
          after: { kind: 'percent', value: 25 },
          better: 'lower',
        },
        { key: 'same', label: { text: 'X' }, before: mxn(1), after: mxn(1) },
      ],
      verdict: { level: 'tight', label: { key: 'advisor.verdicts.tight' } },
    };
    const view = comparisonView(block, ctx);
    assert.equal(view.beforeLabel, 'Hoy');
    assert.deepEqual(
      view.rows.map((r) => [r.change, r.direction, r.tone]),
      [
        ['-$2,000.00', 'down', 'negative'],
        ['+2.5 pts', 'up', 'positive'],
        ['-5 pts', 'down', 'positive'],
        [null, 'same', 'neutral'],
      ],
    );
    assert.deepEqual(view.verdict, {
      level: 'tight',
      label: 'Te alcanza, pero justo',
      tone: 'warning',
    });
  });

  it('question: options, answered state, the user bubble text', () => {
    const block: QuestionBlock = {
      id: 'b7',
      kind: 'question',
      questionId: 'used_this_month',
      prompt: {
        key: 'advisor.questions.used_this_month.prompt',
        values: { name: 'Spotify' },
      },
      options: [
        {
          id: 'yes',
          label: { key: 'advisor.questions.used_this_month.options.yes' },
        },
        {
          id: 'rarely',
          label: { key: 'advisor.questions.used_this_month.options.rarely' },
        },
      ],
      multi: false,
    };
    const open = questionView(block, ctx);
    assert.equal(open.prompt, '¿Usaste Spotify este mes?');
    assert.deepEqual(open.options, [
      { id: 'yes', label: 'Sí' },
      { id: 'rarely', label: 'Casi no' },
    ]);
    assert.equal(open.answered, false);
    const done = questionView({ ...block, answered: ['rarely'] }, ctx);
    assert.equal(done.answered, true);
    assert.deepEqual(done.selected, ['rarely']);
    assert.equal(
      userMessageText(
        {
          text: '',
          answer: { questionId: 'used_this_month', optionIds: ['rarely'] },
        },
        block,
        ctx,
      ),
      'Casi no',
    );
  });

  it('action: buttons while proposed, status after, expiry, failures', () => {
    const block: ActionBlock = {
      id: 'b8',
      kind: 'action',
      actionId: 'a1',
      type: 'pause_recurring',
      summary: {
        key: 'advisor.actions.summaries.pause_recurring',
        values: { name: 'Netflix' },
      },
      details: [
        {
          label: { key: 'advisor.actions.details.monthlySaving' },
          value: mxn(219),
        },
      ],
      status: 'proposed',
      expiresAt: '2026-12-08T12:00:00.000Z',
    };
    const now = new Date('2026-12-07T12:00:00Z');
    const proposed = actionView(block, ctx, now);
    assert.equal(proposed.summary, 'Pausar Netflix');
    assert.deepEqual(proposed.details, [
      { label: 'Ahorro al mes', value: '$219.00' },
    ]);
    assert.equal(proposed.canDecide, true);
    assert.equal(proposed.statusLabel, null);
    assert.equal(proposed.confirmLabel, 'Confirmar');

    const expired = actionView(block, ctx, new Date('2026-12-09T00:00:00Z'));
    assert.equal(expired.status, 'expired');
    assert.equal(expired.canDecide, false);

    const failed = actionView(
      { ...block, status: 'failed', failure: 'stale' },
      ctx,
      now,
    );
    assert.equal(failed.statusLabel, 'No se pudo aplicar');
    assert.equal(failed.failure, 'Cambió desde la propuesta');
    assert.equal(failed.tone, 'negative');

    const confirmed = actionView(
      { ...block, status: 'confirmed', href: '/payments' },
      ctx,
      now,
    );
    assert.equal(confirmed.statusLabel, 'Confirmado');
    assert.equal(confirmed.href, '/payments');
  });

  it('health block through blockView', () => {
    const block: HealthBlock = {
      id: 'b9',
      kind: 'health',
      score: 58,
      level: 'stable',
      confidence: 'normal',
      factors: [],
    };
    const view = blockView(block, ctx);
    assert.equal(view.kind, 'health');
    if (view.kind === 'health') {
      assert.equal(view.card.rating, 'Estable');
      assert.equal(view.card.percentage, 58);
    }
  });
});
