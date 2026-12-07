import { Injectable } from '@nestjs/common';
import { AiFeatureKey } from '@finnit/database';
import { PrismaService } from '../../services/prisma.service';
import {
  NotFoundError,
  ValidationError,
} from '../../common/exceptions/graphql-error.exception';
import { pageSize } from '../../common/utils/pagination.util';
import { AiModelsService } from '../ai/ai-models.service';
import { AdvisorQuotaService } from './advisor-quota.service';
import type {
  AdvisorConversation,
  AdvisorConversationConnection,
  AdvisorMessage,
  AdvisorMessageConnection,
  AdvisorStatus,
} from './dto/advisor.dto';

const encode = (value: string) => Buffer.from(value).toString('base64url');
const decode = (cursor: string) => Buffer.from(cursor, 'base64url').toString();

export const MAX_TITLE_LENGTH = 120;

/** Conversations and messages (read, rename, delete), consent and status. */
@Injectable()
export class AdvisorConversationsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly ai: AiModelsService,
    private readonly quota: AdvisorQuotaService,
  ) {}

  async status(userId: string, enabled: boolean): Promise<AdvisorStatus> {
    const [user, quota, aiAvailable] = await Promise.all([
      this.prisma.user.findUnique({
        where: { id: userId },
        select: { advisorConsentAt: true },
      }),
      this.quota.status(userId),
      enabled
        ? this.ai.isAiAvailable(AiFeatureKey.financial_advisor)
        : Promise.resolve(false),
    ]);
    return {
      enabled,
      consented: Boolean(user?.advisorConsentAt),
      aiAvailable,
      dailyLimit: quota.dailyLimit,
      dailyLeft: quota.dailyLeft,
      monthlyLimit: quota.monthlyLimit,
      monthlyLeft: quota.monthlyLeft,
      dailyResetAt: new Date(quota.dailyResetAt),
      monthlyResetAt: new Date(quota.monthlyResetAt),
    };
  }

  /** Records the consent (the first time; accepting again keeps the date). */
  async acceptConsent(userId: string, now = new Date()): Promise<void> {
    await this.prisma.user.updateMany({
      where: { id: userId, advisorConsentAt: null },
      data: { advisorConsentAt: now },
    });
  }

  /** Newest activity first; the cursor is `lastMessageAt|id`. */
  async conversations(
    userId: string,
    first?: number | null,
    after?: string | null,
  ): Promise<AdvisorConversationConnection> {
    const take = pageSize(first, 20);
    let keyset = {};
    if (after) {
      const [at, id] = decode(after).split('|');
      const date = new Date(at);
      if (!id || Number.isNaN(date.getTime())) {
        throw new ValidationError('Invalid cursor');
      }
      keyset = {
        OR: [
          { lastMessageAt: { lt: date } },
          { lastMessageAt: date, id: { lt: id } },
        ],
      };
    }
    const where = { userId };
    const [rows, totalCount] = await Promise.all([
      this.prisma.advisorConversation.findMany({
        where: { ...where, ...keyset },
        orderBy: [{ lastMessageAt: 'desc' }, { id: 'desc' }],
        take: take + 1,
        select: { id: true, title: true, lastMessageAt: true, createdAt: true },
      }),
      this.prisma.advisorConversation.count({ where }),
    ]);
    const page = rows.slice(0, take);
    const edges = page.map((node) => ({
      node,
      cursor: encode(`${node.lastMessageAt.toISOString()}|${node.id}`),
    }));
    return {
      edges,
      pageInfo: {
        hasNextPage: rows.length > take,
        hasPreviousPage: Boolean(after),
        startCursor: edges[0]?.cursor,
        endCursor: edges[edges.length - 1]?.cursor,
      },
      totalCount,
    };
  }

  /** Oldest first; the cursor is the message's `seq`. */
  async messages(
    userId: string,
    conversationId: string,
    first?: number | null,
    after?: string | null,
  ): Promise<AdvisorMessageConnection> {
    await this.owned(userId, conversationId);
    const take = pageSize(first, 100);
    const afterSeq = after ? Number(decode(after)) : null;
    if (after && !Number.isInteger(afterSeq)) {
      throw new ValidationError('Invalid cursor');
    }
    const where = { conversationId, userId };
    const [rows, totalCount] = await Promise.all([
      this.prisma.advisorMessage.findMany({
        where: {
          ...where,
          ...(afterSeq !== null ? { seq: { gt: afterSeq } } : {}),
        },
        orderBy: { seq: 'asc' },
        take: take + 1,
        select: {
          id: true,
          seq: true,
          role: true,
          text: true,
          answer: true,
          blocks: true,
          facts: true,
          status: true,
          createdAt: true,
        },
      }),
      this.prisma.advisorMessage.count({ where }),
    ]);
    const page: AdvisorMessage[] = rows.slice(0, take);
    const edges = page.map((node) => ({
      node,
      cursor: encode(String(node.seq)),
    }));
    return {
      edges,
      pageInfo: {
        hasNextPage: rows.length > take,
        hasPreviousPage: Boolean(after),
        startCursor: edges[0]?.cursor,
        endCursor: edges[edges.length - 1]?.cursor,
      },
      totalCount,
    };
  }

  async rename(
    userId: string,
    id: string,
    title: string,
  ): Promise<AdvisorConversation> {
    const clean = title.replace(/\s+/g, ' ').trim();
    if (!clean || clean.length > MAX_TITLE_LENGTH) {
      throw new ValidationError(
        `The title must have 1 to ${MAX_TITLE_LENGTH} characters`,
      );
    }
    await this.owned(userId, id);
    return this.prisma.advisorConversation.update({
      where: { id },
      data: { title: clean },
      select: { id: true, title: true, lastMessageAt: true, createdAt: true },
    });
  }

  /** Deletes a conversation with its messages and actions; usage rows stay (cost history). */
  async delete(
    userId: string,
    id: string,
    isRunning: (id: string) => boolean,
  ): Promise<boolean> {
    await this.owned(userId, id);
    if (isRunning(id))
      throw new ValidationError('Wait for the answer to finish');
    await this.prisma.$transaction(async (tx) => {
      await tx.advisorUsage.updateMany({
        where: { conversationId: id, userId },
        data: { conversationId: null },
      });
      await tx.advisorAction.deleteMany({
        where: { conversationId: id, userId },
      });
      await tx.advisorMessage.deleteMany({
        where: { conversationId: id, userId },
      });
      await tx.advisorConversation.delete({ where: { id } });
    });
    return true;
  }

  /** Deletes every conversation that isn't writing an answer; returns how many. */
  async deleteAll(
    userId: string,
    isRunning: (id: string) => boolean,
  ): Promise<number> {
    const rows = await this.prisma.advisorConversation.findMany({
      where: { userId },
      select: { id: true },
    });
    const ids = rows.filter((r) => !isRunning(r.id)).map((r) => r.id);
    if (ids.length === 0) return 0;
    await this.prisma.$transaction(async (tx) => {
      await tx.advisorUsage.updateMany({
        where: { conversationId: { in: ids }, userId },
        data: { conversationId: null },
      });
      await tx.advisorAction.deleteMany({
        where: { conversationId: { in: ids }, userId },
      });
      await tx.advisorMessage.deleteMany({
        where: { conversationId: { in: ids }, userId },
      });
      await tx.advisorConversation.deleteMany({
        where: { id: { in: ids }, userId },
      });
    });
    return ids.length;
  }

  private async owned(userId: string, id: string): Promise<void> {
    const row = await this.prisma.advisorConversation.findFirst({
      where: { id, userId },
      select: { id: true },
    });
    if (!row) throw new NotFoundError('Conversation not found');
  }
}
