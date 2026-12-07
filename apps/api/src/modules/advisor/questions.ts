/**
 * The only questions the advisor may ask (question blocks): the rules
 * catalog (`@finnit/rules/advisor-questions`) and the essentials
 * questionnaire (ids `essentials.<key>`). Mirrors core's
 * `advisor/questions.ts` (same message keys).
 */
import {
  ADVISOR_QUESTIONS,
  isAdvisorQuestionId,
  isValidAnswer,
} from '@finnit/rules/advisor-questions';
import type { QuestionBlock } from '@finnit/rules/advisor-blocks';
import {
  ESSENTIAL_QUESTIONS,
  type EssentialQuestion,
} from '../recurring-expenses/essentials/recurring-essentials';

export const ESSENTIALS_PREFIX = 'essentials.';

export function essentialKeyOf(questionId: string): EssentialQuestion | null {
  if (!questionId.startsWith(ESSENTIALS_PREFIX)) return null;
  const k = questionId.slice(ESSENTIALS_PREFIX.length);
  return Object.prototype.hasOwnProperty.call(ESSENTIAL_QUESTIONS, k)
    ? (k as EssentialQuestion)
    : null;
}

export const ESSENTIAL_QUESTION_IDS = (
  Object.keys(ESSENTIAL_QUESTIONS) as EssentialQuestion[]
).map((k) => `${ESSENTIALS_PREFIX}${k}`);

export function isKnownQuestion(questionId: string): boolean {
  return isAdvisorQuestionId(questionId) || essentialKeyOf(questionId) !== null;
}

export function questionOptions(questionId: string): readonly string[] {
  if (isAdvisorQuestionId(questionId))
    return ADVISOR_QUESTIONS[questionId].options;
  const k = essentialKeyOf(questionId);
  return k ? ESSENTIAL_QUESTIONS[k] : [];
}

export function isMulti(questionId: string): boolean {
  return isAdvisorQuestionId(questionId)
    ? ADVISOR_QUESTIONS[questionId].multi
    : false;
}

/** A known question answered with its own, distinct options (one unless multi). */
export function isValidQuestionAnswer(
  questionId: string,
  optionIds: readonly string[],
): boolean {
  if (isAdvisorQuestionId(questionId))
    return isValidAnswer(questionId, optionIds);
  const k = essentialKeyOf(questionId);
  return (
    k !== null &&
    optionIds.length === 1 &&
    (ESSENTIAL_QUESTIONS[k] as readonly string[]).includes(optionIds[0])
  );
}

/** Usage questions talk about one recurring expense: their prompt needs {name}. */
export function needsName(questionId: string): boolean {
  return (
    isAdvisorQuestionId(questionId) &&
    ADVISOR_QUESTIONS[questionId].group === 'usage'
  );
}

function promptKey(questionId: string): string {
  const k = essentialKeyOf(questionId);
  return k
    ? `recurring.analytics.questionnaire.questions.${k}.label`
    : `advisor.questions.${questionId}.prompt`;
}

function optionKey(questionId: string, option: string): string {
  const k = essentialKeyOf(questionId);
  return k
    ? `recurring.analytics.questionnaire.questions.${k}.options.${option}`
    : `advisor.questions.${questionId}.options.${option}`;
}

export function questionBlock(
  id: string,
  questionId: string,
  name?: string,
): QuestionBlock {
  return {
    id,
    kind: 'question',
    questionId,
    prompt: name
      ? { key: promptKey(questionId), values: { name } }
      : { key: promptKey(questionId) },
    options: questionOptions(questionId).map((o) => ({
      id: o,
      label: { key: optionKey(questionId, o) },
    })),
    multi: isMulti(questionId),
  };
}
