import {
  HEALTH_LEVELS,
  type AdvisorTone,
  type HealthBlock,
  type HealthFactorStatus,
  type HealthFactorView,
  type HealthLevel,
} from '../advisor/blocks';
import { formatValue, type AdvisorFormatContext } from '../advisor/format';

/**
 * The financial health "termómetro" as plain props: the Inicio card
 * (`financialHealth` query, no AI) and the advisor's health block share it.
 * Rendered with `FinancialHealthChart` ({ percentage, label, rating,
 * caption }) plus the factor list (an InfoHint on Inicio, a table in the
 * advisor).
 */

export const FINANCIAL_HEALTH_FIELDS =
  'score level confidence currency factors computedAt';

export const FINANCIAL_HEALTH_QUERY = `query FinancialHealth { financialHealth { ${FINANCIAL_HEALTH_FIELDS} } }`;

export interface ApiFinancialHealth {
  score: number;
  level: string;
  confidence: string;
  currency: string;
  factors: HealthFactorView[];
  computedAt: string;
}

export interface HealthFactorRow {
  key: HealthFactorView['key'];
  name: string;
  /** The factor's figure, or "Sin datos". */
  value: string;
  status: HealthFactorStatus;
  statusLabel: string;
  tone: AdvisorTone;
  /** 0–100. */
  score: number;
  /** Share of the total, "20%". */
  weight: string;
  /** "Llegar a 10% sumaría unos 6 puntos", when there is a lever. */
  hint: string | null;
}

export interface HealthCardView {
  /** 0–100 (the chart's `percentage`). */
  percentage: number;
  level: HealthLevel;
  /** The chart's heading: "Salud financiera". */
  label: string;
  /** The level: "Estable". */
  rating: string;
  tone: AdvisorTone;
  caption: string;
  lowConfidence: boolean;
  factors: HealthFactorRow[];
  /** The factor whose lever adds the most points (its hint), or null. */
  topLever: string | null;
}

const isLevel = (v: string): v is HealthLevel =>
  (HEALTH_LEVELS as readonly string[]).includes(v);

export function healthLevelOf(score: number): HealthLevel {
  if (score >= 80) return 'solid';
  if (score >= 65) return 'healthy';
  if (score >= 50) return 'stable';
  if (score >= 35) return 'fragile';
  return 'critical';
}

export function healthTone(level: HealthLevel): AdvisorTone {
  if (level === 'critical') return 'negative';
  if (level === 'fragile') return 'warning';
  if (level === 'stable') return 'neutral';
  return 'positive';
}

const STATUS_TONE: Record<HealthFactorStatus, AdvisorTone> = {
  good: 'positive',
  fair: 'warning',
  poor: 'negative',
  missing: 'neutral',
};

export function buildHealthFactors(
  factors: readonly HealthFactorView[],
  ctx: AdvisorFormatContext,
): HealthFactorRow[] {
  const { t } = ctx.localizer;
  return factors.map((f) => ({
    key: f.key,
    name: t(`health.factors.${f.key}`),
    value:
      f.value && f.status !== 'missing'
        ? formatValue(f.value, ctx)
        : t('health.noData'),
    status: f.status,
    statusLabel: t(`health.status.${f.status}`),
    tone: STATUS_TONE[f.status] ?? 'neutral',
    score: Math.round(f.score),
    weight: `${Math.round(f.weight)}%`,
    hint:
      f.lever && f.lever.points > 0
        ? t('health.lever', {
            target: formatValue(f.lever.target, ctx),
            points: Math.round(f.lever.points),
          })
        : null,
  }));
}

export function buildHealthCard(
  source: ApiFinancialHealth | HealthBlock,
  ctx: AdvisorFormatContext,
): HealthCardView {
  const { t } = ctx.localizer;
  const score = Math.max(0, Math.min(100, Math.round(source.score)));
  const level = isLevel(source.level) ? source.level : healthLevelOf(score);
  const lowConfidence = source.confidence === 'low';
  const factors = buildHealthFactors(
    Array.isArray(source.factors) ? source.factors : [],
    ctx,
  );
  const best = [...(Array.isArray(source.factors) ? source.factors : [])]
    .filter((f) => f.lever && f.lever.points > 0)
    .sort((a, b) => b.lever!.points - a.lever!.points)[0];
  const topLever = best
    ? (factors.find((f) => f.key === best.key)?.hint ?? null)
    : null;
  return {
    percentage: score,
    level,
    label: t('health.title'),
    rating: t(`health.levels.${level}`),
    tone: healthTone(level),
    caption: lowConfidence
      ? t('health.lowConfidence')
      : t(`health.captions.${level}`),
    lowConfidence,
    factors,
    topLever,
  };
}
