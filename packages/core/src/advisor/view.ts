import { MASKED_AMOUNT } from '../finance/mask';
import { formatMoney } from '../finance/money';
import { pieSlices, PIE_COLORS, type PieSlice } from '../finance/pie';
import { buildHealthCard, type HealthCardView } from '../health/view';
import type {
  ActionBlock,
  AdvisorBlock,
  AdvisorTone,
  AffordabilityVerdict,
  BarsBlock,
  ComparisonBlock,
  DonutBlock,
  HealthBlock,
  KpisBlock,
  LineBlock,
  QuestionBlock,
  TableBlock,
} from './blocks';
import { canExpand } from './blocks';
import {
  formatAdvisorDate,
  formatValue,
  labelText,
  numericOf,
  type AdvisorFormatContext,
} from './format';

/**
 * Block view builders: each advisor block as plain props for the shared UI
 * components (`@finnit/ui` / `@finnit/ui-native`, same names and props):
 * `KpiRow`, `SimpleTable` (inline) / `DataTable` (web full screen),
 * `BarChart`, `LineChart`, the donut (`PieSlice`), `FinancialHealthChart`,
 * `ChoiceChips` and the action card. One builder per kind, `blockView`
 * picks it.
 *
 * Labels arrive as message keys (see blocks-keys.ts for the keys the API
 * emits) or names; values arrive raw and are formatted here, masked with
 * "Ocultar montos" (every amount) or the locked privacy PIN (amounts flagged
 * private). Chart props keep their numbers when masked (`masked: true`):
 * the apps hide the axis and tooltips then, as the dashboard does.
 *
 * `variant: 'inline'` is the block inside the chat (tables cut to
 * `INLINE_ROWS` with "Ver todo"); `'full'` is the full-screen view.
 */

export type BlockVariant = 'inline' | 'full';

export interface BlockViewContext extends AdvisorFormatContext {
  variant?: BlockVariant;
}

/** Rows a table shows inside the chat before "Ver todo". */
export const INLINE_ROWS = 5;

interface BlockViewBase {
  id: string;
  title: string | null;
  note: string | null;
  /** "Simulación": figures under the conversation's income simulation. */
  simulated: string | null;
  /** Can open full screen (`canExpand`). */
  expandable: boolean;
}

export interface KpisView extends BlockViewBase {
  kind: 'kpis';
  /** `KpiRow` items. */
  items: { label: string; value: string; tone?: AdvisorTone; hint?: string }[];
}

export interface TableViewColumn {
  key: string;
  label: string;
  align: 'left' | 'right';
}

export interface TableView extends BlockViewBase {
  kind: 'table';
  /** `SimpleTable` props. */
  columns: TableViewColumn[];
  rows: { id: string; cells: Record<string, string>; tone?: AdvisorTone }[];
  totals?: Record<string, string>;
  /** Inline: rows shown; undefined = all. */
  maxRows?: number;
  /** Rows left out inline (0 in full). */
  hiddenRows: number;
  /** "Ver todo (12)", when rows are left out. */
  seeAllLabel: string | null;
}

export interface ChartSeriesView {
  key: string;
  label: string;
  color: string;
}

export interface BarsView extends BlockViewBase {
  kind: 'bars';
  /** `BarChart` props. */
  points: { key: string; label: string; values: Record<string, number> }[];
  series: ChartSeriesView[];
  stacked: boolean;
  formatY: (n: number) => string;
  masked: boolean;
}

export interface LineView extends BlockViewBase {
  kind: 'line';
  /** `LineChart` props. */
  series: (ChartSeriesView & { points: { x: string; y: number }[] })[];
  formatX: (x: string) => string;
  formatY: (n: number) => string;
  zeroLine: boolean;
  markers: { x: string; label: string }[];
  masked: boolean;
}

export interface DonutView extends BlockViewBase {
  kind: 'donut';
  slices: PieSlice[];
  total: string;
  masked: boolean;
}

export interface HealthView extends BlockViewBase {
  kind: 'health';
  card: HealthCardView;
}

export type ChangeDirection = 'up' | 'down' | 'same';

export interface ComparisonRowView {
  key: string;
  label: string;
  before: string;
  after: string;
  /** "+$1,200.00" / "-3 pts"; null when the values can't be compared. */
  change: string | null;
  direction: ChangeDirection;
  tone: AdvisorTone;
}

export interface ComparisonView extends BlockViewBase {
  kind: 'comparison';
  beforeLabel: string;
  afterLabel: string;
  rows: ComparisonRowView[];
  verdict: {
    level: AffordabilityVerdict;
    label: string;
    tone: AdvisorTone;
  } | null;
}

export interface QuestionView extends BlockViewBase {
  kind: 'question';
  questionId: string;
  prompt: string;
  /** `ChoiceChips` props. */
  options: { id: string; label: string }[];
  multi: boolean;
  selected: string[];
  answered: boolean;
  /** Multi-choice questions send with this button. */
  submitLabel: string;
}

export interface ActionView extends BlockViewBase {
  kind: 'action';
  actionId: string;
  type: ActionBlock['type'];
  summary: string;
  details: { label: string; value: string }[];
  status: ActionBlock['status'];
  /** "Confirmado", "Descartado"…; null while proposed. */
  statusLabel: string | null;
  tone: AdvisorTone;
  /** Proposed and not expired: "Confirmar" / "Descartar" show. */
  canDecide: boolean;
  confirmLabel: string;
  rejectLabel: string;
  /** Why it failed ("Cambió desde la propuesta"). */
  failure: string | null;
  href: string | null;
  hrefLabel: string;
}

export type BlockView =
  | KpisView
  | TableView
  | BarsView
  | LineView
  | DonutView
  | HealthView
  | ComparisonView
  | QuestionView
  | ActionView;

function base(block: AdvisorBlock, ctx: BlockViewContext): BlockViewBase {
  return {
    id: block.id,
    title: labelText(block.title, ctx.localizer) || null,
    note: labelText(block.note, ctx.localizer) || null,
    simulated: block.simulated ? ctx.localizer.t('advisor.blocks.simulated') : null,
    expandable: canExpand(block),
  };
}

/** Formats chart numbers in the block's unit. */
function unitFormatter(
  unit: 'money' | 'percent' | 'count',
  currency: string | undefined,
  ctx: BlockViewContext,
): { format: (n: number) => string; masked: boolean } {
  if (unit === 'money') {
    if (ctx.hideAmounts) return { format: () => MASKED_AMOUNT, masked: true };
    const cur = currency ?? 'MXN';
    return {
      format: (n) =>
        formatMoney(n, cur, ctx.localizer.locale, { wholeUnits: true }),
      masked: false,
    };
  }
  if (unit === 'percent') {
    return {
      format: (n) => formatValue({ kind: 'percent', value: n }, ctx),
      masked: false,
    };
  }
  return {
    format: (n) => formatValue({ kind: 'number', value: n }, ctx),
    masked: false,
  };
}

const color = (i: number) => PIE_COLORS[i % PIE_COLORS.length]!;

export function kpisView(block: KpisBlock, ctx: BlockViewContext): KpisView {
  return {
    ...base(block, ctx),
    kind: 'kpis',
    items: block.items.map((item) => {
      const hint = labelText(item.hint, ctx.localizer);
      return {
        label: labelText(item.label, ctx.localizer),
        value: formatValue(item.value, ctx),
        ...(item.tone ? { tone: item.tone } : {}),
        ...(hint ? { hint } : {}),
      };
    }),
  };
}

export function tableView(block: TableBlock, ctx: BlockViewContext): TableView {
  const { t } = ctx.localizer;
  const first = block.rows[0];
  const columns = block.columns.map((c) => {
    const sample = first?.cells[c.key];
    const numeric =
      sample?.kind === 'money' ||
      sample?.kind === 'percent' ||
      sample?.kind === 'number';
    return {
      key: c.key,
      label: labelText(c.label, ctx.localizer),
      align: c.align ?? (numeric ? 'right' : 'left'),
    } as TableViewColumn;
  });
  const cellsOf = (cells: TableBlock['rows'][number]['cells']) =>
    Object.fromEntries(
      block.columns.map((c) => [c.key, formatValue(cells[c.key], ctx)]),
    );
  const rows = block.rows.map((r) => ({
    id: r.id,
    cells: cellsOf(r.cells),
    ...(r.tone ? { tone: r.tone } : {}),
  }));
  const inline = (ctx.variant ?? 'inline') === 'inline';
  const hiddenRows = inline ? Math.max(0, rows.length - INLINE_ROWS) : 0;
  return {
    ...base(block, ctx),
    kind: 'table',
    expandable: true,
    columns,
    rows,
    ...(block.totals ? { totals: cellsOf(block.totals) } : {}),
    ...(inline ? { maxRows: INLINE_ROWS } : {}),
    hiddenRows,
    seeAllLabel:
      hiddenRows > 0
        ? t('advisor.blocks.seeAll', { count: rows.length })
        : null,
  };
}

export function barsView(block: BarsBlock, ctx: BlockViewContext): BarsView {
  const { format, masked } = unitFormatter(block.unit, block.currency, ctx);
  return {
    ...base(block, ctx),
    kind: 'bars',
    points: block.points.map((p) => ({
      key: p.key,
      label: labelText(p.label, ctx.localizer),
      values: p.values,
    })),
    series: block.series.map((s, i) => ({
      key: s.key,
      label: labelText(s.label, ctx.localizer),
      color: color(i),
    })),
    stacked: block.stacked,
    formatY: format,
    masked,
  };
}

export function lineView(block: LineBlock, ctx: BlockViewContext): LineView {
  const { format, masked } = unitFormatter(block.unit, block.currency, ctx);
  return {
    ...base(block, ctx),
    kind: 'line',
    series: block.series.map((s, i) => ({
      key: s.key,
      label: labelText(s.label, ctx.localizer),
      color: color(i),
      points: s.points,
    })),
    formatX: (x) => formatAdvisorDate(x, ctx, { short: true }),
    formatY: format,
    zeroLine: block.zeroLine ?? false,
    markers: (block.markers ?? []).map((m) => ({
      x: m.x,
      label: labelText(m.label, ctx.localizer),
    })),
    masked,
  };
}

export function donutView(block: DonutBlock, ctx: BlockViewContext): DonutView {
  const masked = ctx.hideAmounts;
  const money = (n: number) =>
    masked
      ? MASKED_AMOUNT
      : formatMoney(n, block.currency, ctx.localizer.locale);
  const slices = pieSlices(
    block.slices.map((s) => ({
      key: s.key,
      label: labelText(s.label, ctx.localizer),
      value: s.value,
      count: 0,
    })),
    { money, otherLabel: ctx.localizer.t('advisor.values.other') },
  );
  return {
    ...base(block, ctx),
    kind: 'donut',
    slices,
    total: money(
      block.slices.reduce((sum, s) => sum + Math.max(0, s.value), 0),
    ),
    masked,
  };
}

export function healthView(
  block: HealthBlock,
  ctx: BlockViewContext,
): HealthView {
  return {
    ...base(block, ctx),
    kind: 'health',
    card: buildHealthCard(block, ctx),
  };
}

function changeText(
  before: ComparisonBlock['rows'][number]['before'],
  after: ComparisonBlock['rows'][number]['after'],
  diff: number,
  ctx: BlockViewContext,
): string | null {
  if (before.kind === 'money' && after.kind === 'money') {
    if (before.currency !== after.currency) return null;
    return formatValue(
      {
        kind: 'money',
        amount: diff,
        currency: after.currency,
        private: before.private || after.private,
      },
      ctx,
      { sign: 'always' },
    );
  }
  if (before.kind === 'percent' && after.kind === 'percent') {
    return ctx.localizer.t('advisor.blocks.percentPoints', {
      value: formatValue({ kind: 'number', value: diff }, ctx, {
        sign: 'always',
      }),
    });
  }
  if (before.kind === 'number' && after.kind === 'number') {
    return formatValue({ ...after, value: diff }, ctx, { sign: 'always' });
  }
  return null;
}

const VERDICT_TONE: Record<AffordabilityVerdict, AdvisorTone> = {
  comfortable: 'positive',
  tight: 'warning',
  risky: 'negative',
  not_affordable: 'negative',
};

export function comparisonView(
  block: ComparisonBlock,
  ctx: BlockViewContext,
): ComparisonView {
  const rows = block.rows.map((row) => {
    const a = numericOf(row.before);
    const b = numericOf(row.after);
    const diff = a !== null && b !== null ? b - a : null;
    const direction: ChangeDirection =
      diff === null || Math.abs(diff) < 1e-9
        ? 'same'
        : diff > 0
          ? 'up'
          : 'down';
    const tone: AdvisorTone =
      !row.better || direction === 'same'
        ? 'neutral'
        : (direction === 'up') === (row.better === 'higher')
          ? 'positive'
          : 'negative';
    return {
      key: row.key,
      label: labelText(row.label, ctx.localizer),
      before: formatValue(row.before, ctx),
      after: formatValue(row.after, ctx),
      change:
        diff === null || direction === 'same'
          ? null
          : changeText(row.before, row.after, diff, ctx),
      direction,
      tone,
    };
  });
  const verdict = block.verdict
    ? {
        level: block.verdict.level,
        label:
          labelText(block.verdict.label, ctx.localizer) ||
          ctx.localizer.t(`advisor.verdicts.${block.verdict.level}`),
        tone: VERDICT_TONE[block.verdict.level] ?? 'neutral',
      }
    : null;
  return {
    ...base(block, ctx),
    kind: 'comparison',
    beforeLabel: labelText(block.beforeLabel, ctx.localizer),
    afterLabel: labelText(block.afterLabel, ctx.localizer),
    rows,
    verdict,
  };
}

export function questionView(
  block: QuestionBlock,
  ctx: BlockViewContext,
): QuestionView {
  return {
    ...base(block, ctx),
    kind: 'question',
    questionId: block.questionId,
    prompt: labelText(block.prompt, ctx.localizer),
    options: block.options.map((o) => ({
      id: o.id,
      label: labelText(o.label, ctx.localizer),
    })),
    multi: block.multi,
    selected: block.answered ?? [],
    answered: Array.isArray(block.answered),
    submitLabel: ctx.localizer.t('advisor.questions.submit'),
  };
}

const ACTION_TONE: Record<ActionBlock['status'], AdvisorTone> = {
  proposed: 'neutral',
  confirmed: 'positive',
  rejected: 'neutral',
  expired: 'warning',
  failed: 'negative',
};

const FAILURES = ['stale', 'not_found', 'invalid'] as const;

export function actionView(
  block: ActionBlock,
  ctx: BlockViewContext,
  now: Date = new Date(),
): ActionView {
  const { t } = ctx.localizer;
  const expired =
    block.status === 'expired' ||
    (block.status === 'proposed' &&
      Number.isFinite(Date.parse(block.expiresAt)) &&
      Date.parse(block.expiresAt) <= now.getTime());
  const status: ActionBlock['status'] = expired ? 'expired' : block.status;
  const failure =
    status === 'failed'
      ? (FAILURES as readonly string[]).includes(block.failure ?? '')
        ? t(
            `advisor.actions.failures.${block.failure as (typeof FAILURES)[number]}`,
          )
        : t('advisor.actions.failures.other')
      : null;
  return {
    ...base(block, ctx),
    kind: 'action',
    actionId: block.actionId,
    type: block.type,
    summary:
      labelText(block.summary, ctx.localizer) ||
      t(`advisor.actions.types.${block.type}`),
    details: block.details.map((d) => ({
      label: labelText(d.label, ctx.localizer),
      value: formatValue(d.value, ctx),
    })),
    status,
    statusLabel:
      status === 'proposed' ? null : t(`advisor.actions.status.${status}`),
    tone: ACTION_TONE[status] ?? 'neutral',
    canDecide: status === 'proposed',
    confirmLabel: t('advisor.actions.confirm'),
    rejectLabel: t('advisor.actions.reject'),
    failure,
    href: block.href ?? null,
    hrefLabel: t('advisor.actions.view'),
  };
}

/** Any block as its view. */
export function blockView(
  block: AdvisorBlock,
  ctx: BlockViewContext,
): BlockView {
  switch (block.kind) {
    case 'kpis':
      return kpisView(block, ctx);
    case 'table':
      return tableView(block, ctx);
    case 'bars':
      return barsView(block, ctx);
    case 'line':
      return lineView(block, ctx);
    case 'donut':
      return donutView(block, ctx);
    case 'health':
      return healthView(block, ctx);
    case 'comparison':
      return comparisonView(block, ctx);
    case 'question':
      return questionView(block, ctx);
    case 'action':
      return actionView(block, ctx);
  }
}

/**
 * The user's bubble: their text, or for an answer the chosen options'
 * labels ("Sí, lo comparto").
 */
export function userMessageText(
  message: {
    text: string;
    answer: { questionId: string; optionIds: string[] } | null;
  },
  question: QuestionBlock | null,
  ctx: Pick<AdvisorFormatContext, 'localizer'>,
): string {
  if (message.text) return message.text;
  if (!message.answer) return '';
  const labels = message.answer.optionIds.map((id) => {
    const option = question?.options.find((o) => o.id === id);
    return option ? labelText(option.label, ctx.localizer) : id;
  });
  return labels.filter(Boolean).join(', ');
}
