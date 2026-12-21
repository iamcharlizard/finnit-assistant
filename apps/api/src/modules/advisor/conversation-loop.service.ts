import { Injectable, Logger } from '@nestjs/common';
import { AiFeatureKey, AiProvider, Prisma } from '@finnit/database';
import type { AdvisorBlock, AdvisorFacts } from '@finnit/rules/advisor-blocks';
import type {
  AdvisorErrorCode,
  AdvisorEvent,
} from '@finnit/rules/advisor-events';
import { PrismaService } from '../../services/prisma.service';
import {
  AiModelsService,
  NoUsableAiModelError,
  type ConverseOutcome,
} from '../ai/ai-models.service';
import { ADVISOR_CALL_TIMEOUT_MS } from '../ai/ai-feature-defaults';
import {
  AiProviderError,
  callIdSequence,
  type ChatTurn,
  type ToolCallPart,
  type ToolResultPart,
} from '../ai/providers/ai-provider';
import type { AppLocale } from '../translation/locale';
import type { IncomeScenario } from './tools/income-scenario';
import { systemPrompt } from './advisor-prompt';
import { FactRegistry, RefRegistry, ToolInputError } from './facts';
import { dropUnknownPlaceholders, strayDigits } from './guardrails';
import { AdvisorToolRegistry } from './tools/registry';
import type { ToolContext, ToolOutput } from './tools/tool.types';

export const MAX_ROUNDS = 6;
export const MAX_TOOL_CALLS_PER_ROUND = 6;
export const MAX_TOKENS = 1500;
export const TURN_TIMEOUT_MS = 90_000;

export interface LoopInput {
  userId: string;
  locale: AppLocale;
  today: string;
  privacyUnlocked: boolean;
  conversationId: string;
  /** The assistant message being written. */
  messageId: string;
  /** The conversation before this turn. */
  history: ChatTurn[];
  /** The user's new message as a model turn. */
  userTurn: ChatTurn;
  facts: FactRegistry;
  /**
   * Fact and block ids of the conversation's stored messages: the answer
   * may cite them again (the client keeps every turn's facts).
   */
  known?: { facts: ReadonlySet<string>; blocks: ReadonlySet<string> };
  refs: RefRegistry;
  answers: Map<string, string[]>;
  /** The income simulation the conversation is under (`set_income_scenario`). */
  scenario?: IncomeScenario | null;
  /** Aborted by /cancel. */
  signal: AbortSignal;
  emit: (event: AdvisorEvent) => void;
  /** Overrides for tests. */
  turnTimeoutMs?: number;
}

export interface LoopOutcome {
  status: 'complete' | 'error' | 'cancelled';
  errorCode?: AdvisorErrorCode;
  text: string;
  /** The model-facing turns of this turn (after the user's), stored verbatim. */
  parts: ChatTurn[];
  blocks: AdvisorBlock[];
  facts: AdvisorFacts;
  aiModelId: string | null;
}

interface UsageRow {
  aiModelId: string | null;
  provider: AiProvider;
  modelId: string;
  inputTokens: number;
  outputTokens: number;
  cachedTokens: number;
  latencyMs: number;
  status: string;
  flags?: Prisma.InputJsonValue;
}

/**
 * One advisor turn: the model is called with the tools; its tool calls
 * run (in parallel, at most MAX_TOOL_CALLS_PER_ROUND a round), their
 * results go back, until it answers, asks (ask_user / propose_action end
 * the turn) or MAX_ROUNDS is reached. Every figure it may cite is a fact
 * registered by a tool. Each model call is logged in AdvisorUsage.
 */
@Injectable()
export class ConversationLoopService {
  private readonly logger = new Logger(ConversationLoopService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly ai: AiModelsService,
    private readonly tools: AdvisorToolRegistry,
  ) {}

  async run(input: LoopInput): Promise<LoopOutcome> {
    const timeout = new AbortController();
    const timer = setTimeout(
      () => timeout.abort(),
      input.turnTimeoutMs ?? TURN_TIMEOUT_MS,
    );
    const signal = AbortSignal.any([input.signal, timeout.signal]);
    const deadline = Date.now() + (input.turnTimeoutMs ?? TURN_TIMEOUT_MS);
    const turns: ChatTurn[] = [];
    const blocks: AdvisorBlock[] = [];
    const usage: UsageRow[] = [];
    const memo = new Map<string, Promise<unknown>>();
    const ctx: ToolContext = {
      userId: input.userId,
      locale: input.locale,
      today: input.today,
      privacyUnlocked: input.privacyUnlocked,
      conversationId: input.conversationId,
      messageId: input.messageId,
      facts: input.facts,
      refs: input.refs,
      answers: input.answers,
      scenario: { value: input.scenario ?? null },
      signal,
      memo<T>(key: string, load: () => Promise<T>): Promise<T> {
        let value = memo.get(key) as Promise<T> | undefined;
        if (!value) {
          value = load();
          memo.set(key, value);
        }
        return value;
      },
    };
    const system = systemPrompt({ locale: input.locale, today: input.today });
    const newCallId = callIdSequence([...input.history, input.userTurn]);
    const texts: string[] = [];
    let aiModelId: string | null = null;
    let status: LoopOutcome['status'] = 'complete';
    let errorCode: AdvisorErrorCode | undefined;

    try {
      for (let round = 0; round < MAX_ROUNDS; round++) {
        if (signal.aborted) break;
        let streamedThisRound = false;
        const started = Date.now();
        let outcome: ConverseOutcome;
        try {
          outcome = await this.ai.converse(
            {
              system,
              messages: [...input.history, input.userTurn, ...turns],
              tools: this.tools.definitions(),
              maxTokens: MAX_TOKENS,
              timeoutMs: Math.max(
                1000,
                Math.min(ADVISOR_CALL_TIMEOUT_MS, deadline - Date.now()),
              ),
              signal,
              newCallId,
              onTextDelta: (delta) => {
                if (!streamedThisRound && texts.some((t) => t)) {
                  input.emit({ type: 'text.delta', text: '\n\n' });
                }
                streamedThisRound = true;
                input.emit({ type: 'text.delta', text: delta });
              },
            },
            { feature: AiFeatureKey.financial_advisor },
          );
        } catch (error) {
          if (error instanceof AiProviderError) {
            usage.push({
              aiModelId: null,
              provider: error.provider,
              modelId: 'unknown',
              inputTokens: 0,
              outputTokens: 0,
              cachedTokens: 0,
              latencyMs: Date.now() - started,
              status: signal.aborted
                ? input.signal.aborted
                  ? 'cancelled'
                  : 'timeout'
                : 'error',
            });
          }
          throw error;
        }
        const { model, result } = outcome;
        aiModelId = model.id;
        usage.push({
          aiModelId: model.id,
          provider: model.provider,
          modelId: model.modelId,
          inputTokens: result.usage.inputTokens,
          outputTokens: result.usage.outputTokens,
          cachedTokens: result.usage.cachedTokens,
          latencyMs: Date.now() - started,
          status: 'ok',
        });
        turns.push({ role: 'assistant', parts: result.parts });
        if (result.text.trim()) texts.push(result.text.trim());
        if (result.stop !== 'tool_use' || result.toolCalls.length === 0) break;

        const { results, endsTurn } = await this.runTools(
          ctx,
          result.toolCalls,
          input.emit,
          blocks,
        );
        turns.push({ role: 'user', parts: results });
        if (endsTurn) break;
      }
      if (signal.aborted) {
        status = input.signal.aborted ? 'cancelled' : 'error';
        if (!input.signal.aborted) errorCode = 'timeout';
      }
    } catch (error) {
      if (signal.aborted) {
        status = input.signal.aborted ? 'cancelled' : 'error';
        if (!input.signal.aborted) errorCode = 'timeout';
      } else {
        status = 'error';
        errorCode =
          error instanceof NoUsableAiModelError ? 'ai_unavailable' : 'internal';
        if (!(error instanceof NoUsableAiModelError)) {
          this.logger.error(
            `Advisor turn failed: ${(error as Error).message}`,
            (error as Error).stack,
          );
        }
      }
    } finally {
      clearTimeout(timer);
    }

    const blockIds = new Set(blocks.map((b) => b.id));
    const text = dropUnknownPlaceholders(
      texts.join('\n\n'),
      (id) => input.facts.has(id) || Boolean(input.known?.facts.has(id)),
      (id) => blockIds.has(id) || Boolean(input.known?.blocks.has(id)),
    );
    if (status === 'complete' && !text && blocks.length === 0) {
      status = 'error';
      errorCode = 'internal';
    }
    if (text) input.emit({ type: 'text', text });
    if (usage.length) {
      usage[usage.length - 1].flags = { strayDigits: strayDigits(text) };
      await this.logUsage(input, usage);
    }
    return {
      status,
      ...(errorCode ? { errorCode } : {}),
      text,
      parts: turns,
      blocks,
      facts: input.facts.all(),
      aiModelId,
    };
  }

  /** Runs one round's tool calls in parallel; failures become error results. */
  private async runTools(
    ctx: ToolContext,
    calls: ToolCallPart[],
    emit: (event: AdvisorEvent) => void,
    blocks: AdvisorBlock[],
  ): Promise<{ results: ToolResultPart[]; endsTurn: boolean }> {
    const allowed = calls.slice(0, MAX_TOOL_CALLS_PER_ROUND);
    const settled = await Promise.allSettled(
      allowed.map(async (call) => {
        emit({ type: 'tool.start', callId: call.id, name: call.name });
        const tool = this.tools.get(call.name);
        try {
          if (!tool) throw new ToolInputError(`Unknown tool ${call.name}`);
          // Its own flag: whether the blocks show simulated figures.
          const callCtx: ToolContext = { ...ctx, call: { simulated: false } };
          const output = await tool.run(callCtx, call.input ?? {});
          if (callCtx.call?.simulated) {
            for (const block of output.blocks ?? []) block.simulated = true;
          }
          emit({
            type: 'tool.end',
            callId: call.id,
            name: call.name,
            ok: true,
          });
          return output;
        } catch (error) {
          emit({
            type: 'tool.end',
            callId: call.id,
            name: call.name,
            ok: false,
          });
          throw error;
        }
      }),
    );
    let endsTurn = false;
    const results: ToolResultPart[] = allowed.map((call, i) => {
      const s = settled[i];
      if (s.status === 'rejected') {
        const error = s.reason as Error;
        if (!(error instanceof ToolInputError)) {
          this.logger.warn(
            `Advisor tool ${call.name} failed: ${error?.message}`,
          );
        }
        return {
          type: 'tool_result',
          callId: call.id,
          name: call.name,
          isError: true,
          content: {
            error:
              error instanceof ToolInputError
                ? error.message
                : 'The tool failed; try another way or tell the user it is not available now.',
          },
        };
      }
      const output: ToolOutput = s.value;
      this.publish(ctx, output, emit, blocks);
      if (output.endsTurn) endsTurn = true;
      return {
        type: 'tool_result',
        callId: call.id,
        name: call.name,
        content: output.data,
      };
    });
    for (const call of calls.slice(MAX_TOOL_CALLS_PER_ROUND)) {
      results.push({
        type: 'tool_result',
        callId: call.id,
        name: call.name,
        isError: true,
        content: {
          error: `At most ${MAX_TOOL_CALLS_PER_ROUND} tool calls per round`,
        },
      });
    }
    return { results, endsTurn };
  }

  /** New facts first, then the blocks that cite them. */
  private publish(
    ctx: ToolContext,
    output: ToolOutput,
    emit: (event: AdvisorEvent) => void,
    blocks: AdvisorBlock[],
  ): void {
    const fresh = ctx.facts.takeFresh();
    if (Object.keys(fresh).length) emit({ type: 'facts', facts: fresh });
    for (const block of output.blocks ?? []) {
      blocks.push(block);
      if (block.kind === 'action') emit({ type: 'action', block: block });
      else emit({ type: 'block', block });
    }
  }

  private async logUsage(input: LoopInput, rows: UsageRow[]): Promise<void> {
    try {
      await this.prisma.advisorUsage.createMany({
        data: rows.map((r) => ({
          userId: input.userId,
          conversationId: input.conversationId,
          messageId: input.messageId,
          aiModelId: r.aiModelId,
          provider: r.provider,
          modelId: r.modelId,
          inputTokens: r.inputTokens,
          outputTokens: r.outputTokens,
          cachedTokens: r.cachedTokens,
          latencyMs: r.latencyMs,
          status: r.status,
          ...(r.flags !== undefined ? { flags: r.flags } : {}),
        })),
      });
    } catch (error) {
      this.logger.warn(`Advisor usage not logged: ${(error as Error).message}`);
    }
  }
}
