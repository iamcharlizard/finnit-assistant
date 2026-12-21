import { randomUUID } from 'node:crypto';
import { Injectable, Logger } from '@nestjs/common';
import {
  AdvisorMessageRole,
  AdvisorMessageStatus,
  AiFeatureKey,
  Prisma,
  type User,
} from '@finnit/database';
import type { AdvisorBlock, QuestionBlock } from '@finnit/rules/advisor-blocks';
import type {
  AdvisorErrorCode,
  AdvisorEvent,
} from '@finnit/rules/advisor-events';
import { PrismaService } from '../../services/prisma.service';
import { AiModelsService } from '../ai/ai-models.service';
import type { AppLocale } from '../translation/locale';
import {
  AdvisorQuotaExceeded,
  AdvisorQuotaService,
} from './advisor-quota.service';
import { buildHistory, userTurn } from './advisor-context';
import { ConversationLoopService } from './conversation-loop.service';
import { FactRegistry, knownIds, lastIds, RefRegistry } from './facts';
import { userText } from './guardrails';
import { isValidQuestionAnswer } from './questions';
import { scenarioFromHistory } from './tools/income-scenario';
import { todayKey } from '../financial-health/finance-inputs.service';

export const MAX_TEXT_LENGTH = 2000;
export const TITLE_LENGTH = 60;
/** A pending answer older than this was left by a crash: it no longer blocks. */
export const STALE_PENDING_MS = 3 * 60 * 1000;

/** Refused before anything streams: the controller answers `status` + `body` as JSON. */
export class TurnError extends Error {
  constructor(
    readonly status: number,
    readonly body: {
      error: AdvisorErrorCode;
      period?: 'day' | 'month';
      resetAt?: string;
      message?: string;
    },
  ) {
    super(body.error);
    this.name = 'TurnError';
  }
}

interface SendBody {
  text?: string;
  answer?: { questionId: string; optionIds: string[] };
}

export interface PreparedTurn {
  userId: string;
  locale: AppLocale;
  privacyUnlocked: boolean;
  conversationId: string;
  /** Set when this turn created the conversation. */
  title?: string;
  userMessageId: string;
  messageId: string;
  counted: boolean;
  controller: AbortController;
}

/** Parses the body: exactly one of a non-empty text or a well-formed answer. */
export function parseSendBody(body: unknown): SendBody {
  const invalid = () => new TurnError(400, { error: 'invalid_request' });
  if (!body || typeof body !== 'object') throw invalid();
  const b = body as { text?: unknown; answer?: unknown };
  const hasText = typeof b.text === 'string' && b.text.trim().length > 0;
  const hasAnswer = b.answer !== undefined && b.answer !== null;
  if (hasText === hasAnswer) throw invalid();
  if (hasText) {
    const text = userText(b.text as string, MAX_TEXT_LENGTH);
    if (!text) throw invalid();
    return { text };
  }
  const a = b.answer as { questionId?: unknown; optionIds?: unknown };
  if (
    typeof a !== 'object' ||
    typeof a.questionId !== 'string' ||
    !Array.isArray(a.optionIds) ||
    !a.optionIds.every((o) => typeof o === 'string') ||
    !isValidQuestionAnswer(a.questionId, a.optionIds)
  ) {
    throw invalid();
  }
  return {
    answer: { questionId: a.questionId, optionIds: a.optionIds },
  };
}

/** The conversation title: the first text, cut at TITLE_LENGTH (no model call). */
export function titleOf(text: string): string {
  const clean = text.replace(/\s+/g, ' ').trim();
  return clean.length > TITLE_LENGTH
    ? `${clean.slice(0, TITLE_LENGTH - 1).trimEnd()}…`
    : clean;
}

/**
 * Starting and running advisor turns: the checks before streaming
 * (consent, AI available, one turn at a time per conversation, quota), the
 * messages saved before the model is called, and everything saved after.
 * A turn keeps running when the client disconnects; `cancel` aborts it.
 */
@Injectable()
export class AdvisorTurnsService {
  private readonly logger = new Logger(AdvisorTurnsService.name);
  /** Turns running on this instance, by conversation id. */
  private readonly running = new Map<string, AbortController>();

  constructor(
    private readonly prisma: PrismaService,
    private readonly ai: AiModelsService,
    private readonly quota: AdvisorQuotaService,
    private readonly loop: ConversationLoopService,
  ) {}

  isRunning(conversationId: string): boolean {
    return this.running.has(conversationId);
  }

  async prepare(input: {
    user: Pick<User, 'id' | 'advisorConsentAt'>;
    conversationId: string;
    body: unknown;
    locale: AppLocale;
    privacyUnlocked: boolean;
    now?: Date;
  }): Promise<PreparedTurn> {
    const { user } = input;
    const now = input.now ?? new Date();
    const body = parseSendBody(input.body);
    const consent = await this.prisma.user.findUnique({
      where: { id: user.id },
      select: { advisorConsentAt: true },
    });
    if (!consent?.advisorConsentAt) {
      throw new TurnError(403, { error: 'consent_required' });
    }
    const isNew = input.conversationId === 'new';
    if (isNew && !body.text)
      throw new TurnError(400, { error: 'invalid_request' });
    const controller = new AbortController();
    if (!isNew) {
      const exists = await this.prisma.advisorConversation.findFirst({
        where: { id: input.conversationId, userId: user.id },
        select: { id: true },
      });
      if (!exists) throw new TurnError(404, { error: 'not_found' });
      // Checked and taken with no await in between: a second request on
      // this instance sees it at once.
      if (this.running.has(input.conversationId)) {
        throw new TurnError(409, { error: 'busy' });
      }
      this.running.set(input.conversationId, controller);
    }
    const release = (conversationId: string) => {
      if (this.running.get(conversationId) === controller) {
        this.running.delete(conversationId);
      }
    };
    const counted = Boolean(body.text);
    try {
      if (!(await this.ai.isAiAvailable(AiFeatureKey.financial_advisor))) {
        throw new TurnError(503, { error: 'ai_unavailable' });
      }
      const userMessageId = randomUUID();
      const saved = await this.prisma.$transaction(async (tx) => {
        if (!isNew) {
          // Other instances: the conversation row stays locked until this
          // transaction ends, so the pending check, the seq and the inserts
          // below run one turn at a time.
          await tx.$queryRaw`SELECT id FROM "AdvisorConversation" WHERE id = ${input.conversationId} FOR UPDATE`;
          await this.checkPending(tx, input.conversationId, now);
        }
        if (counted) {
          await this.quota.reserve(user.id, tx, {
            messageId: userMessageId,
            now,
          });
        } else {
          // An answer to a question doesn't use a message, but needs one left.
          await this.quota.ensureRoom(user.id, tx, now);
        }
        const title = isNew ? titleOf(body.text!) : undefined;
        const conversation = isNew
          ? await tx.advisorConversation.create({
              data: { userId: user.id, title, lastMessageAt: now },
            })
          : await tx.advisorConversation.update({
              where: { id: input.conversationId },
              data: { lastMessageAt: now },
            });
        if (body.answer)
          await this.markAnswered(tx, conversation.id, body.answer);
        const last = await tx.advisorMessage.aggregate({
          where: { conversationId: conversation.id },
          _max: { seq: true },
        });
        const seq = (last._max.seq ?? 0) + 1;
        const userMessage = await tx.advisorMessage.create({
          data: {
            id: userMessageId,
            conversationId: conversation.id,
            userId: user.id,
            seq,
            role: AdvisorMessageRole.user,
            text: body.text ?? null,
            ...(body.answer ? { answer: body.answer } : {}),
            status: AdvisorMessageStatus.complete,
            counted,
            createdAt: now,
          },
        });
        const assistant = await tx.advisorMessage.create({
          data: {
            conversationId: conversation.id,
            userId: user.id,
            seq: seq + 1,
            role: AdvisorMessageRole.assistant,
            status: AdvisorMessageStatus.pending,
            createdAt: now,
          },
        });
        return { conversation, title, userMessage, assistant };
      });
      if (isNew) this.running.set(saved.conversation.id, controller);
      return {
        userId: user.id,
        locale: input.locale,
        privacyUnlocked: input.privacyUnlocked,
        conversationId: saved.conversation.id,
        ...(saved.title ? { title: saved.title } : {}),
        userMessageId: saved.userMessage.id,
        messageId: saved.assistant.id,
        counted,
        controller,
      };
    } catch (error) {
      if (!isNew) release(input.conversationId);
      if (error instanceof AdvisorQuotaExceeded) {
        throw new TurnError(429, {
          error: 'quota_exceeded',
          period: error.period,
          resetAt: error.resetAt,
        });
      }
      throw error;
    }
  }

  /**
   * Another instance (or a crash) left an answer being written. A recent
   * one blocks; an older one was left by a crash: it ends as an error and
   * its user message is given back. Runs with the conversation row locked.
   */
  private async checkPending(
    tx: Prisma.TransactionClient,
    conversationId: string,
    now: Date,
  ): Promise<void> {
    const pending = await tx.advisorMessage.findFirst({
      where: { conversationId, status: AdvisorMessageStatus.pending },
      select: { id: true, seq: true, createdAt: true },
    });
    if (!pending) return;
    if (now.getTime() - pending.createdAt.getTime() < STALE_PENDING_MS) {
      throw new TurnError(409, { error: 'busy' });
    }
    await tx.advisorMessage.update({
      where: { id: pending.id },
      data: { status: AdvisorMessageStatus.error },
    });
    const asked = await tx.advisorMessage.findFirst({
      where: {
        conversationId,
        seq: pending.seq - 1,
        role: AdvisorMessageRole.user,
      },
      select: { id: true, counted: true },
    });
    if (asked?.counted) {
      await tx.advisorMessage.update({
        where: { id: asked.id },
        data: { counted: false },
      });
      await this.quota.refund(tx, [asked.id]);
    }
  }

  /** The answer must match the latest unanswered question block with that id. */
  private async markAnswered(
    tx: Prisma.TransactionClient,
    conversationId: string,
    answer: { questionId: string; optionIds: string[] },
  ): Promise<void> {
    const messages = await tx.advisorMessage.findMany({
      where: { conversationId, role: AdvisorMessageRole.assistant },
      select: { id: true, blocks: true },
      orderBy: { seq: 'desc' },
      take: 10,
    });
    for (const m of messages) {
      if (!Array.isArray(m.blocks)) continue;
      const blocks = m.blocks as unknown as AdvisorBlock[];
      const i = blocks.findIndex(
        (b) =>
          b.kind === 'question' &&
          b.questionId === answer.questionId &&
          !b.answered,
      );
      if (i === -1) continue;
      const updated = blocks.map((b, j) =>
        j === i
          ? {
              ...(b as QuestionBlock),
              answered: answer.optionIds,
            }
          : b,
      );
      await tx.advisorMessage.update({
        where: { id: m.id },
        data: { blocks: updated as unknown as Prisma.InputJsonValue },
      });
      return;
    }
    throw new TurnError(400, {
      error: 'invalid_request',
      message: 'That question was not asked',
    });
  }

  /** Runs a prepared turn to the end (never throws) and saves it. */
  async run(
    turn: PreparedTurn,
    emit: (event: AdvisorEvent) => void,
  ): Promise<void> {
    const safeEmit = (event: AdvisorEvent) => {
      try {
        emit(event);
      } catch {
        // The client left: keep going, the turn is saved anyway.
      }
    };
    try {
      safeEmit({
        type: 'turn.start',
        conversationId: turn.conversationId,
        userMessageId: turn.userMessageId,
        messageId: turn.messageId,
        ...(turn.title ? { title: turn.title } : {}),
      });
      const [conversation, messages] = await Promise.all([
        this.prisma.advisorConversation.findUniqueOrThrow({
          where: { id: turn.conversationId },
          select: { refs: true },
        }),
        this.prisma.advisorMessage.findMany({
          where: { conversationId: turn.conversationId },
          select: {
            id: true,
            role: true,
            text: true,
            answer: true,
            parts: true,
            facts: true,
            blocks: true,
            status: true,
          },
          orderBy: { seq: 'asc' },
        }),
      ]);
      const before = messages.filter(
        (m) => m.id !== turn.userMessageId && m.id !== turn.messageId,
      );
      const current = messages.find((m) => m.id === turn.userMessageId);
      const answers = new Map<string, string[]>();
      for (const m of messages) {
        const a = m.answer as {
          questionId?: string;
          optionIds?: string[];
        } | null;
        if (m.role === 'user' && a?.questionId && Array.isArray(a.optionIds)) {
          answers.set(a.questionId, a.optionIds);
        }
      }
      const ids = lastIds(before);
      const facts = new FactRegistry(ids.fact, ids.block);
      const refs = new RefRegistry(conversation.refs);
      const outcome = await this.loop.run({
        userId: turn.userId,
        locale: turn.locale,
        today: todayKey(),
        privacyUnlocked: turn.privacyUnlocked,
        conversationId: turn.conversationId,
        messageId: turn.messageId,
        history: buildHistory(before),
        userTurn: userTurn(current ?? { text: null, answer: null }) ?? {
          role: 'user',
          parts: [{ type: 'text', text: '…' }],
        },
        facts,
        known: knownIds(before),
        refs,
        answers,
        scenario: scenarioFromHistory(before),
        signal: turn.controller.signal,
        emit: safeEmit,
      });
      await this.prisma.$transaction(async (tx) => {
        await tx.advisorMessage.update({
          where: { id: turn.messageId },
          data: {
            text: outcome.text || null,
            parts: outcome.parts as unknown as Prisma.InputJsonValue,
            blocks: outcome.blocks as unknown as Prisma.InputJsonValue,
            facts: outcome.facts,
            status: outcome.status,
            aiModelId: outcome.aiModelId,
          },
        });
        // A turn the AI failed doesn't use up a message.
        if (outcome.status === 'error' && turn.counted) {
          await tx.advisorMessage.update({
            where: { id: turn.userMessageId },
            data: { counted: false },
          });
          await this.quota.refund(tx, [turn.userMessageId]);
        }
        await tx.advisorConversation.update({
          where: { id: turn.conversationId },
          data: {
            lastMessageAt: new Date(),
            ...(refs.dirty ? { refs: refs.toJSON() } : {}),
          },
        });
      });
      if (outcome.status === 'error') {
        safeEmit({ type: 'error', code: outcome.errorCode ?? 'internal' });
      }
      safeEmit({
        type: 'turn.end',
        messageId: turn.messageId,
        status: outcome.status,
        quota: await this.quota.status(turn.userId),
      });
    } catch (error) {
      this.logger.error(
        `Advisor turn ${turn.messageId} could not be saved: ${(error as Error).message}`,
        (error as Error).stack,
      );
      await this.prisma
        .$transaction([
          this.prisma.advisorMessage.updateMany({
            where: { id: turn.messageId, status: AdvisorMessageStatus.pending },
            data: { status: AdvisorMessageStatus.error },
          }),
          this.prisma.advisorMessage.updateMany({
            where: { id: turn.userMessageId },
            data: { counted: false },
          }),
          this.prisma.advisorQuotaEntry.deleteMany({
            where: { messageId: turn.userMessageId },
          }),
        ])
        .catch(() => undefined);
      safeEmit({ type: 'error', code: 'internal' });
      safeEmit({
        type: 'turn.end',
        messageId: turn.messageId,
        status: 'error',
        quota: await this.quota.status(turn.userId).catch(() => emptyQuota()),
      });
    } finally {
      if (this.running.get(turn.conversationId) === turn.controller) {
        this.running.delete(turn.conversationId);
      }
    }
  }

  /** Aborts this conversation's running turn (if it runs here). */
  async cancel(userId: string, conversationId: string): Promise<void> {
    const owned = await this.prisma.advisorConversation.findFirst({
      where: { id: conversationId, userId },
      select: { id: true },
    });
    if (!owned) throw new TurnError(404, { error: 'not_found' });
    this.running.get(conversationId)?.abort();
  }
}

function emptyQuota() {
  const now = new Date().toISOString();
  return {
    dailyLimit: 0,
    dailyLeft: 0,
    monthlyLimit: 0,
    monthlyLeft: 0,
    dailyResetAt: now,
    monthlyResetAt: now,
  };
}
