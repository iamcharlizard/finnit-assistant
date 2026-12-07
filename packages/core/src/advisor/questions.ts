import {
  ADVISOR_QUESTIONS,
  isAdvisorQuestionId,
  type AdvisorQuestionId,
} from '@finnit/rules/advisor-questions';

import type { Localizer } from '../i18n/translator';
import {
  ESSENTIAL_QUESTIONS,
  type EssentialQuestionKey,
} from '../recurring/essentials';
import type { AdvisorLabel, QuestionBlock } from './blocks';

/**
 * Question blocks' copy. The advisor may only ask the questions of the
 * rules catalog (`@finnit/rules/advisor-questions`, keys
 * `advisor.questions.<id>.prompt` / `.options.<option>`) and the essentials
 * questionnaire (`recurring/essentials`, question id `essentials.<key>`,
 * keys `recurring.analytics.questionnaire.questions.<key>.label` /
 * `.options.<option>`, the same copy as the Pagos screen). The API builds
 * the blocks with these keys; `questionBlockOf` does the same (tests, the
 * API can mirror it).
 */

export const ESSENTIALS_QUESTION_PREFIX = 'essentials.';

export function essentialsQuestionId(key: EssentialQuestionKey): string {
  return `${ESSENTIALS_QUESTION_PREFIX}${key}`;
}

function essentialKeyOf(questionId: string): EssentialQuestionKey | null {
  if (!questionId.startsWith(ESSENTIALS_QUESTION_PREFIX)) return null;
  const key = questionId.slice(ESSENTIALS_QUESTION_PREFIX.length);
  return ESSENTIAL_QUESTIONS.some((q) => q.key === key)
    ? (key as EssentialQuestionKey)
    : null;
}

/** A question id the advisor may ask. */
export function isKnownQuestion(questionId: string): boolean {
  return isAdvisorQuestionId(questionId) || essentialKeyOf(questionId) !== null;
}

/** Option ids of a known question (empty for an unknown one). */
export function questionOptions(questionId: string): readonly string[] {
  if (isAdvisorQuestionId(questionId))
    return ADVISOR_QUESTIONS[questionId].options;
  const key = essentialKeyOf(questionId);
  return key
    ? (ESSENTIAL_QUESTIONS.find((q) => q.key === key)?.options ?? [])
    : [];
}

/** Message key of a question's prompt, or null for an unknown question. */
export function questionPromptKey(questionId: string): string | null {
  if (isAdvisorQuestionId(questionId))
    return `advisor.questions.${questionId}.prompt`;
  const key = essentialKeyOf(questionId);
  return key
    ? `recurring.analytics.questionnaire.questions.${key}.label`
    : null;
}

/** Message key of one option, or null when the question or option is unknown. */
export function questionOptionKey(
  questionId: string,
  optionId: string,
): string | null {
  if (!questionOptions(questionId).includes(optionId)) return null;
  if (isAdvisorQuestionId(questionId)) {
    return `advisor.questions.${questionId}.options.${optionId}`;
  }
  const key = essentialKeyOf(questionId)!;
  return `recurring.analytics.questionnaire.questions.${key}.options.${optionId}`;
}

/** Every message key the catalog uses (for the messages test). */
export function allQuestionKeys(): string[] {
  const ids = [
    ...(Object.keys(ADVISOR_QUESTIONS) as AdvisorQuestionId[]),
    ...ESSENTIAL_QUESTIONS.map((q) => essentialsQuestionId(q.key)),
  ];
  return ids.flatMap((id) => [
    questionPromptKey(id)!,
    ...questionOptions(id).map((o) => questionOptionKey(id, o)!),
  ]);
}

/**
 * The block for a catalog question (what the API's `ask_user` sends), or
 * null for an unknown id. `subject` names what it's about ("Netflix"):
 * prompts take it as `{name}`.
 */
export function questionBlockOf(
  id: string,
  questionId: string,
  { subject }: { subject?: string } = {},
): QuestionBlock | null {
  const promptKey = questionPromptKey(questionId);
  if (!promptKey) return null;
  const prompt: AdvisorLabel = subject
    ? { key: promptKey, values: { name: subject } }
    : { key: promptKey };
  return {
    id,
    kind: 'question',
    questionId,
    prompt,
    options: questionOptions(questionId).map((option) => ({
      id: option,
      label: { key: questionOptionKey(questionId, option)! },
    })),
    multi: isAdvisorQuestionId(questionId)
      ? ADVISOR_QUESTIONS[questionId].multi
      : false,
  };
}

/** A question's prompt in the user's language (empty for an unknown one). */
export function questionPromptText(
  questionId: string,
  localizer: Localizer,
  name = '',
): string {
  const key = questionPromptKey(questionId);
  if (!key) return '';
  const t = localizer.t as unknown as (
    k: string,
    v?: Record<string, string>,
  ) => string;
  return t(key, { name });
}
