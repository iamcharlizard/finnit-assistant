/**
 * "¿Cuánto puedo gastar al mes?": from the user's income, fixed payments and
 * spending habits, how much a month goes to savings, how much is left for
 * everyday spending and how much each credit card can take, so that the
 * financial health stays good. An extrapolation of the user's own averages
 * by fixed rules (no AI), shared by the advisor and any screen.
 */
import { cents, round1 } from './advisor-math';
import { financialHealth, type FinancialHealthInput } from './financial-health';
import type { HealthLevel } from './advisor-blocks';

/** The savings rate (%) the health thermometer scores 100. */
export const IDEAL_SAVINGS_RATE = 20;
/** The savings rate (%) the thermometer calls good ("Bien"); the plan never suggests less. */
export const MIN_SAVINGS_RATE = 10;
/** The highest savings rate a plan suggests from the user's habits. */
export const MAX_SUGGESTED_SAVINGS_RATE = 50;
/** Card utilization (%) that keeps the card factor at its best. */
export const CARD_UTILIZATION_TARGET = 30;
/** Months of essential spending the emergency fund should reach first. */
export const EMERGENCY_TARGET_MONTHS = 3;
/** Steps the suggested rate moves in (%). */
const STEP = 5;

export interface SpendingPlanCard {
  id: string;
  /** The credit limit; null when unknown. */
  limit: number | null;
  /** Fixed payments charged to this card a month (subscriptions, installments). */
  fixedMonthly: number;
  /** Average spending charged to this card a month (fixed included). */
  monthlySpend: number;
}

export interface SpendingPlanInput {
  /** Average monthly income, or the amount the user said. */
  monthlyIncome: number;
  /** Average monthly spending, fixed payments included. */
  monthlyExpenses: number;
  /** Recurring expenses (loans aside) as a monthly amount. */
  recurringMonthly: number;
  /** Monthly payments of every open debt. */
  monthlyDebtPayments: number;
  liquidBalance: number;
  /** Essential spending a month; null → all spending. */
  essentialMonthlySpend: number | null;
  cards: SpendingPlanCard[];
  /** The rate the user chose (%); null → suggested. */
  savingsTargetPct: number | null;
  /** To score the health if the plan is followed. */
  healthInput: FinancialHealthInput | null;
}

export type SavingsSource =
  /** The user's own target. */
  | 'user_target'
  /** They already save at least the ideal: keep that habit. */
  | 'keep_current'
  /** One step up from what they save now, between 10 % and 20 %. */
  | 'step_up'
  /** The fixed payments leave no room for the usual target. */
  | 'fixed_costs_limit';

export interface SpendingPlanCardResult {
  id: string;
  fixedMonthly: number;
  /** Average spending on the card now. */
  currentMonthly: number;
  /** Its share of everyday spending, kept from the user's habits (0–1). */
  variableShare: number;
  /** What the plan leaves for this card a month, habits kept. */
  planned: number;
  /** The most it could take a month if every everyday expense went on it. */
  ifAllOnCard: number;
  /** 30 % of the limit; null without a limit. */
  utilizationCap: number | null;
  /** The monthly amount to stay under: planned, held down by the cap. */
  recommended: number;
  /** The most a month: if all on the card, held down by the cap. */
  maxMonthly: number;
  /** What holds `maxMonthly` down. */
  limitedBy: 'budget' | 'utilization';
}

export interface SpendingPlan {
  /** False without income, or when fixed payments and savings take more than it. */
  feasible: boolean;
  monthlyIncome: number;
  savingsRate: number;
  savingsSource: SavingsSource;
  /** The savings rate now ((income − spending) / income), %; null without income. */
  currentSavingsRate: number | null;
  savings: number;
  /** Recurring + debt payments. */
  fixed: number;
  recurringMonthly: number;
  monthlyDebtPayments: number;
  /** What is left a month for everything else (food, outings, shopping…). */
  everyday: number;
  /** Everyday spending now: spending minus fixed payments. */
  currentEveryday: number;
  /** Positive: everyday spending to cut a month; negative: room left. */
  cutNeeded: number;
  /** The highest rate the fixed payments allow, %. */
  maxSavingsRate: number;
  emergency: {
    months: number | null;
    /** Missing for EMERGENCY_TARGET_MONTHS (0 once reached). */
    gap: number;
    /** Months the plan's savings take to close the gap; null when nothing is saved. */
    monthsToTarget: number | null;
  };
  cards: SpendingPlanCardResult[];
  health: {
    now: { score: number; level: HealthLevel } | null;
    ifFollowed: { score: number; level: HealthLevel } | null;
  };
}

const floorStep = (value: number) => Math.floor(value / STEP) * STEP;

/** The rate the plan uses and why. */
export function suggestedSavingsRate(input: {
  monthlyIncome: number;
  monthlyExpenses: number;
  fixed: number;
  savingsTargetPct: number | null;
}): { rate: number; source: SavingsSource; maxRate: number } {
  const income = input.monthlyIncome;
  const maxRate =
    income > 0 ? Math.max(0, ((income - input.fixed) / income) * 100) : 0;
  if (input.savingsTargetPct !== null) {
    return { rate: input.savingsTargetPct, source: 'user_target', maxRate };
  }
  const current = ((income - input.monthlyExpenses) / income) * 100;
  let rate: number;
  let source: SavingsSource;
  if (current >= IDEAL_SAVINGS_RATE) {
    rate = Math.min(MAX_SUGGESTED_SAVINGS_RATE, floorStep(current));
    source = 'keep_current';
  } else {
    rate = Math.min(
      IDEAL_SAVINGS_RATE,
      Math.max(MIN_SAVINGS_RATE, floorStep(current) + STEP),
    );
    source = 'step_up';
  }
  if (rate > maxRate) {
    rate = Math.max(0, floorStep(maxRate));
    source = 'fixed_costs_limit';
  }
  return { rate, source, maxRate: round1(maxRate) };
}

export function spendingPlan(input: SpendingPlanInput): SpendingPlan {
  const income = Math.max(0, input.monthlyIncome);
  const fixed = cents(
    Math.max(0, input.recurringMonthly) +
      Math.max(0, input.monthlyDebtPayments),
  );
  const currentEveryday = cents(Math.max(0, input.monthlyExpenses - fixed));
  const essential =
    input.essentialMonthlySpend && input.essentialMonthlySpend > 0
      ? input.essentialMonthlySpend
      : Math.max(0, input.monthlyExpenses);

  const { rate, source, maxRate } =
    income > 0
      ? suggestedSavingsRate({
          monthlyIncome: income,
          monthlyExpenses: input.monthlyExpenses,
          fixed,
          savingsTargetPct: input.savingsTargetPct,
        })
      : { rate: 0, source: 'fixed_costs_limit' as const, maxRate: 0 };
  const savings = cents((income * rate) / 100);
  const rawEveryday = income - savings - fixed;
  const everyday = cents(Math.max(0, rawEveryday));
  const feasible = income > 0 && rawEveryday >= 0;

  // Everyday spending on each card, kept in the share the user's habits show.
  const cardVariable = input.cards.map((c) =>
    Math.max(0, c.monthlySpend - c.fixedMonthly),
  );
  const variableTotal = Math.max(
    currentEveryday,
    cardVariable.reduce((s, v) => s + v, 0),
  );
  const cards = input.cards.map((card, i): SpendingPlanCardResult => {
    const share = variableTotal > 0 ? cardVariable[i]! / variableTotal : 0;
    const fixedOnCard = Math.max(0, card.fixedMonthly);
    const planned = cents(fixedOnCard + everyday * share);
    const ifAllOnCard = cents(fixedOnCard + everyday);
    const cap =
      card.limit && card.limit > 0
        ? cents((card.limit * CARD_UTILIZATION_TARGET) / 100)
        : null;
    const maxMonthly = cap === null ? ifAllOnCard : Math.min(ifAllOnCard, cap);
    return {
      id: card.id,
      fixedMonthly: cents(fixedOnCard),
      currentMonthly: cents(Math.max(0, card.monthlySpend)),
      variableShare: Math.round(share * 1000) / 1000,
      planned,
      ifAllOnCard,
      utilizationCap: cap,
      recommended: cap === null ? planned : Math.min(planned, cap),
      maxMonthly,
      limitedBy: cap !== null && cap < ifAllOnCard ? 'utilization' : 'budget',
    };
  });

  const liquid = Math.max(0, input.liquidBalance);
  const runway = essential > 0 ? round1(liquid / essential) : null;
  const gap = cents(Math.max(0, essential * EMERGENCY_TARGET_MONTHS - liquid));
  const score = (h: FinancialHealthInput | null) => {
    if (!h) return null;
    const r = financialHealth(h);
    return { score: r.score, level: r.level };
  };

  return {
    feasible,
    monthlyIncome: cents(income),
    savingsRate: rate,
    savingsSource: source,
    currentSavingsRate:
      income > 0
        ? round1(((income - input.monthlyExpenses) / income) * 100)
        : null,
    savings,
    fixed,
    recurringMonthly: cents(Math.max(0, input.recurringMonthly)),
    monthlyDebtPayments: cents(Math.max(0, input.monthlyDebtPayments)),
    everyday,
    currentEveryday,
    cutNeeded: cents(currentEveryday - everyday),
    maxSavingsRate: maxRate,
    emergency: {
      months: runway,
      gap,
      monthsToTarget:
        gap === 0 ? 0 : savings > 0 ? Math.ceil(gap / savings) : null,
    },
    cards,
    health: {
      now: score(input.healthInput),
      ifFollowed:
        input.healthInput && feasible
          ? score({
              ...input.healthInput,
              monthlyIncome: income,
              monthlyExpenses: income - savings,
            })
          : null,
    },
  };
}
