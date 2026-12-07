/**
 * What recurring expenses cost by essential level (as judged by the AI after
 * the questionnaire) and what cutting the dispensable ones, or trimming the
 * reducible ones, would save. Loans and installments are owed, not choices:
 * they are left out. Used by "Pagos recurrentes" → Análisis and the advisor.
 */
import { cents } from './advisor-math';

export type EssentialLevel = 'essential' | 'reducible' | 'dispensable';

export const ESSENTIAL_LEVELS: readonly EssentialLevel[] = [
  'essential',
  'reducible',
  'dispensable',
];

export interface SavingsExpense {
  kind: string;
  debtId?: string | null;
  /** Monthly equivalent of the expense. */
  monthlyCost: number;
  essentialLevel?: EssentialLevel | null;
  /** Inactive ones are skipped; missing counts as active. */
  active?: boolean;
}

/** Loans and installments (or anything tied to a debt): owed, not a choice. */
export function isDebtExpense(e: {
  kind: string;
  debtId?: string | null;
}): boolean {
  return e.kind === 'loan' || e.kind === 'installment' || Boolean(e.debtId);
}

export interface MonthlyYearly {
  monthly: number;
  yearly: number;
}

export interface RecurringSavings {
  levels: Record<
    EssentialLevel,
    MonthlyYearly & {
      count: number;
      /** Share of what was analyzed, 0–100 (whole number). */
      percent: number;
    }
  >;
  /** Judged expenses (not loans). */
  analyzed: MonthlyYearly & { count: number };
  /** Active ones (not loans) the AI hasn't judged yet. */
  pending: number;
  savings: {
    /** Cutting every dispensable one. */
    dispensable: MonthlyYearly;
    /** Trimming the reducible ones by `reducibleShare`. */
    reducible: MonthlyYearly;
    total: MonthlyYearly;
  };
}

const monthlyYearly = (monthly: number): MonthlyYearly => ({
  monthly: cents(monthly),
  yearly: cents(monthly * 12),
});

/** `reducibleShare` (0–1, default 0.5): how much of a reducible expense could go. */
export function recurringSavings(
  expenses: readonly SavingsExpense[],
  { reducibleShare = 0.5 }: { reducibleShare?: number } = {},
): RecurringSavings {
  const choices = expenses.filter(
    (e) => e.active !== false && !isDebtExpense(e),
  );
  const analyzed = choices.filter((e) => e.essentialLevel);
  const raw: Record<EssentialLevel, { value: number; count: number }> = {
    essential: { value: 0, count: 0 },
    reducible: { value: 0, count: 0 },
    dispensable: { value: 0, count: 0 },
  };
  for (const e of analyzed) {
    raw[e.essentialLevel!].value += e.monthlyCost;
    raw[e.essentialLevel!].count += 1;
  }
  const analyzedValue = analyzed.reduce((s, e) => s + e.monthlyCost, 0);
  const level = (key: EssentialLevel) => ({
    ...monthlyYearly(raw[key].value),
    count: raw[key].count,
    percent:
      analyzedValue > 0
        ? Math.round((raw[key].value / analyzedValue) * 100)
        : 0,
  });
  const share = Math.min(1, Math.max(0, reducibleShare));
  const dispensable = raw.dispensable.value;
  const reducible = raw.reducible.value * share;

  return {
    levels: {
      essential: level('essential'),
      reducible: level('reducible'),
      dispensable: level('dispensable'),
    },
    analyzed: { ...monthlyYearly(analyzedValue), count: analyzed.length },
    pending: choices.length - analyzed.length,
    savings: {
      dispensable: monthlyYearly(dispensable),
      reducible: monthlyYearly(reducible),
      total: monthlyYearly(dispensable + reducible),
    },
  };
}
