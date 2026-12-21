/**
 * The AI advisor's structured content: what a tool returns for the client to
 * render (tables, charts, the health thermometer, questions, action
 * proposals) and the figures ("facts") its text cites. Every value is raw
 * (numbers, ISO dates, currency codes): clients format them with core's
 * formatters, so locale and "Ocultar montos" keep working, and the model
 * never writes a number into a chart.
 *
 * Shared contract between the API (`modules/advisor/`), the web and the
 * mobile app. Pure types and guards only.
 */

/** Text shown to the user: a message key (`advisor.*`, translated by the
 * client) or a name that comes from the user's data (a merchant, a debt). */
export type AdvisorLabel =
  | { key: string; values?: Record<string, string | number> }
  | { text: string };

/** A raw value, formatted by the client. `private`: hidden while the
 * privacy PIN is locked (the API already left out the private names). */
export type AdvisorValue =
  | { kind: 'money'; amount: number; currency: string; private?: boolean }
  | { kind: 'percent'; value: number }
  | {
      kind: 'number';
      value: number;
      /** mxnPerUsd: an exchange rate, pesos per dollar (4 decimals). */
      unit?: 'months' | 'days' | 'count' | 'points' | 'mxnPerUsd';
    }
  /** `YYYY-MM-DD` (a local day) or `YYYY-MM` (a month). */
  | { kind: 'date'; value: string }
  | { kind: 'text'; label: AdvisorLabel };

/** Figures the assistant's text cites as `[[f3]]`. */
export type AdvisorFacts = Record<string, AdvisorValue>;

export type AdvisorTone = 'positive' | 'negative' | 'warning' | 'neutral';

/** Financial health levels ("termómetro"), worst to best. */
export const HEALTH_LEVELS = [
  'critical',
  'fragile',
  'stable',
  'healthy',
  'solid',
] as const;
export type HealthLevel = (typeof HEALTH_LEVELS)[number];

export const HEALTH_FACTORS = [
  'savingsRate',
  'debtToIncome',
  'emergencyFund',
  'overduePayments',
  'cashCrunch',
  'cardUtilization',
  'budgetAdherence',
] as const;
export type HealthFactorKey = (typeof HEALTH_FACTORS)[number];

export type HealthFactorStatus = 'good' | 'fair' | 'poor' | 'missing';

export interface HealthFactorView {
  key: HealthFactorKey;
  /** The factor's own figure (savings rate %, months of runway…); null when missing. */
  value: AdvisorValue | null;
  /** 0–100 for this factor. */
  score: number;
  /** Share of the total after reweighting missing factors, 0–100. */
  weight: number;
  status: HealthFactorStatus;
  /** What moves it: reaching `target` adds about `points` to the score. */
  lever?: { target: AdvisorValue; points: number };
}

interface BlockBase {
  /** Unique in its conversation (`b1`, `b2`…); the text places it as `[[block:b1]]`. */
  id: string;
  title?: AdvisorLabel;
  note?: AdvisorLabel;
  /**
   * Its figures come from the conversation's income simulation
   * (`set_income_scenario`), not the user's actual income.
   */
  simulated?: boolean;
}

export interface HealthBlock extends BlockBase {
  kind: 'health';
  score: number;
  level: HealthLevel;
  /** `low` with under two months of data. */
  confidence: 'low' | 'normal';
  factors: HealthFactorView[];
}

export interface KpisBlock extends BlockBase {
  kind: 'kpis';
  items: {
    label: AdvisorLabel;
    value: AdvisorValue;
    tone?: AdvisorTone;
    hint?: AdvisorLabel;
  }[];
}

export interface TableColumn {
  key: string;
  label: AdvisorLabel;
  align?: 'left' | 'right';
}

export interface TableBlock extends BlockBase {
  kind: 'table';
  columns: TableColumn[];
  rows: {
    id: string;
    cells: Record<string, AdvisorValue>;
    tone?: AdvisorTone;
  }[];
  totals?: Record<string, AdvisorValue>;
}

export interface ChartSeries {
  key: string;
  label: AdvisorLabel;
}

/** Bars by category or month; `stacked` stacks the series. */
export interface BarsBlock extends BlockBase {
  kind: 'bars';
  unit: 'money' | 'percent' | 'count';
  currency?: string;
  stacked: boolean;
  series: ChartSeries[];
  points: {
    key: string;
    label: AdvisorLabel;
    values: Record<string, number>;
  }[];
}

export interface DonutBlock extends BlockBase {
  kind: 'donut';
  currency: string;
  slices: { key: string; label: AdvisorLabel; value: number }[];
}

/** Lines over time (balance projection, debt payoff). `x` is `YYYY-MM-DD` or `YYYY-MM`. */
export interface LineBlock extends BlockBase {
  kind: 'line';
  unit: 'money' | 'percent' | 'count';
  currency?: string;
  zeroLine?: boolean;
  series: (ChartSeries & { points: { x: string; y: number }[] })[];
  markers?: { x: string; label: AdvisorLabel }[];
}

/** Before / after a decision (a new expense, paying extra on a debt). */
export interface ComparisonBlock extends BlockBase {
  kind: 'comparison';
  beforeLabel: AdvisorLabel;
  afterLabel: AdvisorLabel;
  rows: {
    key: string;
    label: AdvisorLabel;
    before: AdvisorValue;
    after: AdvisorValue;
    /** Which way is better, to color the change. */
    better?: 'higher' | 'lower';
  }[];
  verdict?: { level: AffordabilityVerdict; label: AdvisorLabel };
}

export type AffordabilityVerdict =
  | 'comfortable'
  | 'tight'
  | 'risky'
  | 'not_affordable';

/** A question with fixed options (from core's catalog, never made up by the model). */
export interface QuestionBlock extends BlockBase {
  kind: 'question';
  questionId: string;
  prompt: AdvisorLabel;
  options: { id: string; label: AdvisorLabel }[];
  multi: boolean;
  /** Filled once answered. */
  answered?: string[];
}

export type AdvisorActionStatus =
  | 'proposed'
  | 'confirmed'
  | 'rejected'
  | 'expired'
  | 'failed';

export const ADVISOR_ACTION_TYPES = [
  'pause_recurring',
  'resume_recurring',
  'end_recurring',
  'create_budget',
  'add_goal_contribution',
  'save_essentials_answers',
  'set_savings_target',
] as const;
export type AdvisorActionType = (typeof ADVISOR_ACTION_TYPES)[number];

/** A change the advisor proposes; runs only with `confirmAdvisorAction`. The
 * card's text is built by the server from the validated payload. */
export interface ActionBlock extends BlockBase {
  kind: 'action';
  actionId: string;
  type: AdvisorActionType;
  summary: AdvisorLabel;
  details: { label: AdvisorLabel; value: AdvisorValue }[];
  status: AdvisorActionStatus;
  /** ISO instant. */
  expiresAt: string;
  /** Why it failed (`stale`, `not_found`, `invalid`…). */
  failure?: string;
  /** Where to see the result (a core web href; mobile maps it with appHref). */
  href?: string;
}

export type AdvisorBlock =
  | HealthBlock
  | KpisBlock
  | TableBlock
  | BarsBlock
  | DonutBlock
  | LineBlock
  | ComparisonBlock
  | QuestionBlock
  | ActionBlock;

export type AdvisorBlockKind = AdvisorBlock['kind'];

export const ADVISOR_BLOCK_KINDS: readonly AdvisorBlockKind[] = [
  'health',
  'kpis',
  'table',
  'bars',
  'donut',
  'line',
  'comparison',
  'question',
  'action',
];

/** Blocks a client can open full screen (the rest are already complete inline). */
export function canExpand(block: AdvisorBlock): boolean {
  return (
    block.kind === 'table' ||
    block.kind === 'bars' ||
    block.kind === 'donut' ||
    block.kind === 'line' ||
    block.kind === 'health' ||
    block.kind === 'comparison'
  );
}

/** Loose guard for data read from JSON (stored messages, the stream). */
export function isAdvisorBlock(value: unknown): value is AdvisorBlock {
  if (!value || typeof value !== 'object') return false;
  const v = value as { id?: unknown; kind?: unknown };
  return (
    typeof v.id === 'string' &&
    typeof v.kind === 'string' &&
    (ADVISOR_BLOCK_KINDS as readonly string[]).includes(v.kind)
  );
}
