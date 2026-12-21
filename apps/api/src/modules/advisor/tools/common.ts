import type { AdvisorLabel, AdvisorValue } from '@finnit/rules/advisor-blocks';
import { cents } from '@finnit/rules/advisor-math';
import type { HealthReport } from '../../financial-health/financial-health.service';
import { ADVISOR_NOTE_KEYS } from '../labels';
import { scenarioHealthReport } from './income-scenario';
import type { ToolContext, ToolDeps } from './tool.types';

export const key = (
  k: string,
  values?: Record<string, string | number>,
): AdvisorLabel => (values ? { key: k, values } : { key: k });

export const text = (t: string): AdvisorLabel => ({ text: t });

export const money = (
  amount: number,
  currency: string,
  isPrivate = false,
): AdvisorValue => ({
  kind: 'money',
  amount: cents(amount),
  currency,
  ...(isPrivate ? { private: true } : {}),
});

export const percent = (value: number): AdvisorValue => ({
  kind: 'percent',
  value: Math.round(value * 10) / 10,
});

export const count = (
  value: number,
  unit: 'months' | 'days' | 'count' | 'points' | 'mxnPerUsd' = 'count',
): AdvisorValue => ({ kind: 'number', value, unit });

export const day = (value: string): AdvisorValue => ({ kind: 'date', value });

export const textValue = (label: AdvisorLabel): AdvisorValue => ({
  kind: 'text',
  label,
});

/** The note under a block when other currencies were left out. */
export function excludedNote(currencies: string[]): AdvisorLabel | undefined {
  return currencies.length
    ? key(ADVISOR_NOTE_KEYS.excludedCurrencies, {
        currencies: currencies.join(', '),
      })
    : undefined;
}

/**
 * The health report, computed once per turn: under the conversation's
 * income simulation when one is set (`set_income_scenario`).
 */
export function healthReport(
  ctx: ToolContext,
  deps: ToolDeps,
): Promise<HealthReport> {
  return scenarioHealthReport(ctx, deps);
}

/** Months as `YYYY-MM`, newest last, ending at `today`'s month. */
export function lastMonths(today: string, n: number): string[] {
  const [y, m] = today.split('-').map(Number);
  const out: string[] = [];
  for (let i = n - 1; i >= 0; i--) {
    const d = new Date(Date.UTC(y, m - 1 - i, 1));
    out.push(d.toISOString().slice(0, 7));
  }
  return out;
}

export const dayOf = (date: Date): string => date.toISOString().slice(0, 10);
export const dateOf = (dayKey: string): Date =>
  new Date(`${dayKey}T00:00:00.000Z`);

/** Localized generic name ("Personal loan 2" / "Préstamo personal 2"). */
export function genericName(
  ctx: ToolContext,
  kind: 'personalLoan' | 'lender',
  n: number,
): string {
  const es = ctx.locale === 'es';
  if (kind === 'personalLoan')
    return es ? `Préstamo personal ${n}` : `Personal loan ${n}`;
  return es ? `Prestamista ${n}` : `Lender ${n}`;
}
