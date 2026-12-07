import { safeName } from '../guardrails';
import { ToolInputError } from '../facts';
import {
  ESSENTIAL_QUESTION_IDS,
  essentialKeyOf,
  isKnownQuestion,
  needsName,
  questionBlock,
  questionOptions,
} from '../questions';
import { ADVISOR_QUESTION_IDS } from '@finnit/rules/advisor-questions';
import type { EssentialQuestion } from '../../recurring-expenses/essentials/recurring-essentials';
import { optionalString, requiredString } from './input';
import {
  objectSchema,
  type AdvisorTool,
  type ToolContext,
  type ToolDeps,
} from './tool.types';

const ALL_QUESTION_IDS = [...ADVISOR_QUESTION_IDS, ...ESSENTIAL_QUESTION_IDS];

export function askUserTool(deps: ToolDeps): AdvisorTool {
  return {
    name: 'ask_user',
    description:
      'Ask the user one question with fixed options shown as chips (never invent questions or options). Usage questions (used_this_month, shared, cheaper_plan, keep_priority) need recurringRef. Essentials questions come from get_essentials_questionnaire. The turn ends after this call: write a short lead-in text before calling it, and wait for the answer.',
    parameters: objectSchema(
      {
        questionId: { type: 'string', enum: ALL_QUESTION_IDS },
        recurringRef: {
          type: 'string',
          description: 'r1…, for usage questions',
        },
      },
      ['questionId'],
    ),
    async run(ctx, input) {
      const questionId = requiredString(input, 'questionId');
      if (!isKnownQuestion(questionId)) {
        throw new ToolInputError(`Unknown question "${questionId}"`);
      }
      let name: string | undefined;
      if (needsName(questionId)) {
        const ref = optionalString(input, 'recurringRef');
        if (!ref)
          throw new ToolInputError(
            'recurringRef is required for this question',
          );
        const id = ctx.refs.resolve(ref, 'r');
        const row = await deps.prisma.recurringExpense.findFirst({
          where: { id, userId: ctx.userId },
          select: { name: true },
        });
        if (!row)
          throw new ToolInputError('That recurring expense no longer exists');
        name = safeName(row.name, '—');
      }
      const block = questionBlock(ctx.facts.blockId(), questionId, name);
      return {
        data: {
          asked: questionId,
          options: questionOptions(questionId),
          blocks: [block.id],
          next: 'Stop here and wait for the answer.',
        },
        blocks: [block],
        endsTurn: true,
      };
    },
  };
}

/** Profile answers merged with this conversation's (the conversation wins). */
async function mergedAnswers(
  deps: ToolDeps,
  ctx: ToolContext,
): Promise<{ stored: Record<string, string>; merged: Record<string, string> }> {
  const profile = await deps.essentials.profile(ctx.userId);
  const stored: Record<string, string> = {};
  for (const a of profile?.answers ?? []) stored[a.question] = a.answer;
  const merged = { ...stored };
  for (const [questionId, options] of ctx.answers) {
    const k = essentialKeyOf(questionId);
    if (k && options[0]) merged[k] = options[0];
  }
  return { stored, merged };
}

export function essentialsTool(deps: ToolDeps): AdvisorTool {
  return {
    name: 'get_essentials_questionnaire',
    description:
      'The "What could you cut?" questionnaire behind the essential/reducible/dispensable levels of recurring expenses: which questions are still unanswered (ask them one by one with ask_user). Once every question has an answer in this conversation, calling it again saves the answers and classifies the recurring expenses (then call list_recurring). Set redo=true to ask everything again.',
    parameters: objectSchema({
      redo: { type: 'boolean', description: 'Ask every question again' },
    }),
    async run(ctx, input) {
      const redo = input.redo === true;
      const { stored, merged } = await mergedAnswers(deps, ctx);
      const keys = ESSENTIAL_QUESTION_IDS.map((id) => essentialKeyOf(id)!);
      const fromConversation = new Set(
        [...ctx.answers.keys()]
          .map(essentialKeyOf)
          .filter((k): k is EssentialQuestion => k !== null),
      );
      const unanswered = keys
        .filter((k) => !merged[k] || (redo && !fromConversation.has(k)))
        .map((k) => `essentials.${k}`);
      if (unanswered.length > 0) {
        return {
          data: {
            complete: false,
            unanswered,
            next: 'Ask the first unanswered question with ask_user.',
          },
        };
      }
      const changed = keys.some((k) => stored[k] !== merged[k]);
      if (!changed) {
        return {
          data: {
            complete: true,
            saved: false,
            note: 'Answers already saved; levels are in list_recurring.',
          },
        };
      }
      const result = await deps.essentials.saveProfile(
        ctx.userId,
        keys.map((k) => ({ question: k, answer: merged[k] })),
      );
      return {
        data: {
          complete: true,
          saved: true,
          classified: result.classified,
          aiUnavailable: result.aiUnavailable,
          next: 'Call list_recurring to see the levels.',
        },
      };
    },
  };
}
