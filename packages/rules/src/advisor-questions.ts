/**
 * The only questions the advisor may ask with fixed options (question
 * blocks): ids and option ids, no copy. Clients translate them as
 * `advisor.questions.<id>.prompt` and `advisor.questions.<id>.options.<option>`.
 * The essentials questionnaire lives apart (core `recurring/essentials`).
 */

export interface AdvisorQuestionDef {
  /** `usage`: about a recurring service; `affordability`: about a purchase. */
  group: 'usage' | 'affordability';
  options: readonly string[];
  multi: boolean;
}

export const ADVISOR_QUESTIONS = {
  used_this_month: {
    group: 'usage',
    options: ['yes', 'rarely', 'no'],
    multi: false,
  },
  shared: { group: 'usage', options: ['yes', 'no'], multi: false },
  cheaper_plan: {
    group: 'usage',
    options: ['yes', 'no', 'unknown'],
    multi: false,
  },
  keep_priority: {
    group: 'usage',
    options: ['high', 'medium', 'low'],
    multi: false,
  },
  purchase_kind: {
    group: 'affordability',
    options: ['one_off', 'recurring', 'msi', 'loan'],
    multi: false,
  },
  purchase_need: {
    group: 'affordability',
    options: ['need', 'want'],
    multi: false,
  },
} as const satisfies Record<string, AdvisorQuestionDef>;

export type AdvisorQuestionId = keyof typeof ADVISOR_QUESTIONS;

export const ADVISOR_QUESTION_IDS = Object.keys(
  ADVISOR_QUESTIONS,
) as AdvisorQuestionId[];

export function isAdvisorQuestionId(id: string): id is AdvisorQuestionId {
  return Object.prototype.hasOwnProperty.call(ADVISOR_QUESTIONS, id);
}

/**
 * A known question answered with known, distinct options: exactly one for a
 * single-choice question, at least one for a multiple-choice one.
 */
export function isValidAnswer(
  questionId: string,
  optionIds: readonly string[],
): boolean {
  if (!isAdvisorQuestionId(questionId)) return false;
  const def: AdvisorQuestionDef = ADVISOR_QUESTIONS[questionId];
  if (optionIds.length === 0) return false;
  if (!def.multi && optionIds.length !== 1) return false;
  if (new Set(optionIds).size !== optionIds.length) return false;
  return optionIds.every((id) => def.options.includes(id));
}
