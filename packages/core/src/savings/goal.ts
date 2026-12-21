import type { GqlRunner } from '../graphql/request';
import type { Translate } from '../i18n/translator';

/**
 * The savings goal ("Meta de ahorro"): the share of income the user wants to
 * save a month. The advisor's spending plan uses it; without one it uses
 * the rate Finnit suggests from the user's habits.
 */

export const SAVINGS_TARGET_MIN = 1;
export const SAVINGS_TARGET_MAX = 80;

export interface ApiSavingsGoal {
  targetPct: number | null;
  suggestedPct: number | null;
  suggestedSource: string | null;
  currentPct: number | null;
  currency: string;
}

const FIELDS = `targetPct suggestedPct suggestedSource currentPct currency`;

export const SAVINGS_GOAL_QUERY = `query SavingsGoal { savingsGoal { ${FIELDS} } }`;

export const SET_SAVINGS_TARGET_MUTATION = `mutation SetSavingsTarget($input: SetSavingsTargetInput!) {
  setSavingsTarget(input: $input) { ${FIELDS} }
}`;

export async function fetchSavingsGoal(
  run: GqlRunner,
): Promise<ApiSavingsGoal> {
  const data = await run<{ savingsGoal: ApiSavingsGoal }>(SAVINGS_GOAL_QUERY);
  return data.savingsGoal;
}

/** Saves the target (whole %) or clears it with null. */
export async function saveSavingsTarget(
  run: GqlRunner,
  targetPct: number | null,
): Promise<ApiSavingsGoal> {
  const data = await run<{ setSavingsTarget: ApiSavingsGoal }>(
    SET_SAVINGS_TARGET_MUTATION,
    { input: { targetPct } },
  );
  return data.setSavingsTarget;
}

/** The field's text as a target, or why not (a message key's text). */
export function parseSavingsTarget(
  text: string,
  t: Translate,
): { value: number } | { error: string } {
  const value = Number(text.trim());
  if (
    text.trim() === '' ||
    !Number.isInteger(value) ||
    value < SAVINGS_TARGET_MIN ||
    value > SAVINGS_TARGET_MAX
  ) {
    return {
      error: t('settings.savingsGoal.invalid', {
        min: String(SAVINGS_TARGET_MIN),
        max: String(SAVINGS_TARGET_MAX),
      }),
    };
  }
  return { value };
}

export interface SavingsGoalView {
  /** "20 %" (the user's) or "15 % (sugerida)". */
  value: string;
  /** What Finnit suggests and what they save now (short, for the row). */
  description: string;
  /** The user set their own. */
  custom: boolean;
  /** Text for the field when editing. */
  fieldText: string;
}

export function savingsGoalView(
  goal: ApiSavingsGoal,
  t: Translate,
): SavingsGoalView {
  const pct = (n: number) => t('settings.savingsGoal.pct', { pct: String(n) });
  const custom = goal.targetPct !== null;
  const value = custom
    ? pct(goal.targetPct!)
    : goal.suggestedPct !== null
      ? t('settings.savingsGoal.suggestedValue', {
          pct: String(goal.suggestedPct),
        })
      : t('settings.savingsGoal.notSet');
  const parts: string[] = [];
  if (custom && goal.suggestedPct !== null) {
    parts.push(
      t('settings.savingsGoal.suggested', { pct: String(goal.suggestedPct) }),
    );
  }
  if (goal.currentPct !== null) {
    parts.push(
      t('settings.savingsGoal.current', {
        pct: String(Math.round(goal.currentPct)),
      }),
    );
  } else {
    parts.push(t('settings.savingsGoal.noIncome'));
  }
  return {
    value,
    description: parts.join(' '),
    custom,
    fieldText: String(goal.targetPct ?? goal.suggestedPct ?? ''),
  };
}
