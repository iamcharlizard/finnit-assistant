import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../../services/prisma.service';
import { ValidationError } from '../../../common/exceptions/graphql-error.exception';
import { pageSize } from '../../../common/utils/pagination.util';
import { periodStarts } from '../advisor-quota.service';
import type {
  AdvisorModelUsage,
  AdvisorUsageSummary,
  AdvisorUserUsage,
} from './advisor-usage.dto';

/** Statuses counted as errors ("cancelled" is the user stopping a turn). */
const ERROR_STATUSES = ['error', 'timeout'];

const MONTH_PATTERN = /^(\d{4})-(0[1-9]|1[0-2])$/;

const encode = (value: string) => Buffer.from(value).toString('base64url');
const decode = (cursor: string) => Buffer.from(cursor, 'base64url').toString();

/** The month `month` (YYYY-MM) names, or the current one, in Mexico City. */
export function usageMonth(
  month: string | null | undefined,
  now: Date = new Date(),
): { month: string; start: Date; end: Date } {
  let year: number;
  let index: number;
  if (month) {
    const match = MONTH_PATTERN.exec(month);
    if (!match) throw new ValidationError('month must be YYYY-MM');
    year = Number(match[1]);
    index = Number(match[2]) - 1;
  } else {
    const label = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'America/Mexico_City',
      year: 'numeric',
      month: '2-digit',
    }).format(now);
    [year, index] = [Number(label.slice(0, 4)), Number(label.slice(5, 7)) - 1];
  }
  // Midday of the 15th is inside the month whatever the offset.
  const { monthStart, monthReset } = periodStarts(
    new Date(Date.UTC(year, index, 15, 12)),
  );
  return {
    month: `${year}-${String(index + 1).padStart(2, '0')}`,
    start: monthStart,
    end: monthReset,
  };
}

type UserRow = Omit<AdvisorUserUsage, 'name' | 'email'>;

const tokensOf = (row: { inputTokens: number; outputTokens: number }) =>
  row.inputTokens + row.outputTokens;

/** Most tokens first, then by user id (stable keyset order). */
function compareUsers(a: UserRow, b: UserRow): number {
  if (tokensOf(a) !== tokensOf(b)) return tokensOf(b) - tokensOf(a);
  return a.userId < b.userId ? -1 : a.userId > b.userId ? 1 : 0;
}

/**
 * Admin view of the advisor's usage in one month: AdvisorQuotaEntry rows
 * (messages counted) and AdvisorUsage rows (one per model call). Built from
 * aggregate/groupBy queries; the per-user list is sorted in memory (one row
 * per user who used the advisor that month) and paged with a keyset cursor
 * `tokens|userId`.
 */
@Injectable()
export class AdvisorUsageService {
  constructor(private readonly prisma: PrismaService) {}

  async summary(
    monthArg?: string | null,
    first?: number | null,
    after?: string | null,
    now: Date = new Date(),
  ): Promise<AdvisorUsageSummary> {
    const { month, start, end } = usageMonth(monthArg, now);
    const take = pageSize(first, 50);
    const inMonth = { createdAt: { gte: start, lt: end } };
    const errorsWhere = { ...inMonth, status: { in: ERROR_STATUSES } };

    const [
      messages,
      totals,
      errors,
      byModel,
      modelErrors,
      byUser,
      userMessages,
    ] = await Promise.all([
      this.prisma.advisorQuotaEntry.count({ where: inMonth }),
      this.prisma.advisorUsage.aggregate({
        where: inMonth,
        _count: { _all: true },
        _sum: { inputTokens: true, outputTokens: true, cachedTokens: true },
        _avg: { latencyMs: true },
      }),
      this.prisma.advisorUsage.count({ where: errorsWhere }),
      this.prisma.advisorUsage.groupBy({
        by: ['provider', 'modelId'],
        where: inMonth,
        _count: { _all: true },
        _sum: { inputTokens: true, outputTokens: true, cachedTokens: true },
      }),
      this.prisma.advisorUsage.groupBy({
        by: ['provider', 'modelId'],
        where: errorsWhere,
        _count: { _all: true },
      }),
      this.prisma.advisorUsage.groupBy({
        by: ['userId'],
        where: inMonth,
        _count: { _all: true },
        _sum: { inputTokens: true, outputTokens: true },
        _max: { createdAt: true },
      }),
      this.prisma.advisorQuotaEntry.groupBy({
        by: ['userId'],
        where: inMonth,
        _count: { _all: true },
      }),
    ]);

    const modelKey = (m: { provider: string; modelId: string }) =>
      `${m.provider}|${m.modelId}`;
    const errorsByModel = new Map(
      modelErrors.map((m) => [modelKey(m), m._count._all]),
    );
    const models: AdvisorModelUsage[] = byModel
      .map((m) => ({
        provider: m.provider,
        modelId: m.modelId,
        calls: m._count._all,
        inputTokens: m._sum.inputTokens ?? 0,
        outputTokens: m._sum.outputTokens ?? 0,
        cachedTokens: m._sum.cachedTokens ?? 0,
        errors: errorsByModel.get(modelKey(m)) ?? 0,
      }))
      .sort(
        (a, b) =>
          tokensOf(b) - tokensOf(a) || modelKey(a).localeCompare(modelKey(b)),
      );

    const rows = new Map<string, UserRow>();
    const rowOf = (userId: string) => {
      let row = rows.get(userId);
      if (!row) {
        row = {
          userId,
          messages: 0,
          calls: 0,
          inputTokens: 0,
          outputTokens: 0,
          lastUsedAt: null,
        };
        rows.set(userId, row);
      }
      return row;
    };
    for (const u of byUser) {
      const row = rowOf(u.userId);
      row.calls = u._count._all;
      row.inputTokens = u._sum.inputTokens ?? 0;
      row.outputTokens = u._sum.outputTokens ?? 0;
      row.lastUsedAt = u._max.createdAt ?? null;
    }
    for (const u of userMessages) rowOf(u.userId).messages = u._count._all;
    const sorted = [...rows.values()].sort(compareUsers);

    let from = 0;
    if (after) {
      const [tokens, userId] = decode(after).split('|');
      if (!userId || !/^\d+$/.test(tokens)) {
        throw new ValidationError('Invalid cursor');
      }
      const marker = {
        userId,
        inputTokens: Number(tokens),
        outputTokens: 0,
      } as UserRow;
      from = sorted.findIndex((row) => compareUsers(row, marker) > 0);
      if (from === -1) from = sorted.length;
    }
    const page = sorted.slice(from, from + take);
    const people = page.length
      ? await this.prisma.user.findMany({
          where: { id: { in: page.map((row) => row.userId) } },
          select: { id: true, name: true, email: true },
        })
      : [];
    const personOf = new Map(people.map((p) => [p.id, p]));
    const edges = page.map((row) => ({
      node: {
        ...row,
        name: personOf.get(row.userId)?.name ?? '',
        email: personOf.get(row.userId)?.email ?? '',
      },
      cursor: encode(`${tokensOf(row)}|${row.userId}`),
    }));

    return {
      month,
      totals: {
        messages,
        calls: totals._count._all,
        inputTokens: totals._sum.inputTokens ?? 0,
        outputTokens: totals._sum.outputTokens ?? 0,
        cachedTokens: totals._sum.cachedTokens ?? 0,
        errors,
        averageLatencyMs:
          totals._avg.latencyMs === null || totals._avg.latencyMs === undefined
            ? null
            : Math.round(totals._avg.latencyMs),
      },
      models,
      users: {
        edges,
        pageInfo: {
          hasNextPage: from + take < sorted.length,
          hasPreviousPage: from > 0,
          startCursor: edges[0]?.cursor,
          endCursor: edges[edges.length - 1]?.cursor,
        },
        totalCount: sorted.length,
      },
    };
  }
}
