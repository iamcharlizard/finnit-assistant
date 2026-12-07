import { Injectable } from '@nestjs/common';
import { Prisma } from '@finnit/database';
import type { AdvisorQuota } from '@finnit/rules/advisor-events';
import { PrismaService } from '../../services/prisma.service';
import { DEFAULT_TIME_ZONE } from '../../common/utils/local-date.util';

/** Fallbacks when the GlobalSettings row is missing (same as its column defaults). */
export const DEFAULT_ADVISOR_DAILY_MESSAGES = 30;
export const DEFAULT_ADVISOR_MONTHLY_MESSAGES = 300;

export type AdvisorQuotaPeriod = 'day' | 'month';

export interface AdvisorLimits {
  daily: number;
  monthly: number;
}

/** The user used up their advisor messages for the day or the month. */
export class AdvisorQuotaExceeded extends Error {
  constructor(
    readonly period: AdvisorQuotaPeriod,
    /** ISO instant the limit resets (midnight in Mexico City). */
    readonly resetAt: string,
  ) {
    super(`Advisor message limit reached for this ${period}`);
    this.name = 'AdvisorQuotaExceeded';
  }
}

type Db = Pick<PrismaService, 'advisorQuotaEntry'>;

/**
 * How many advisor messages a user may send: GlobalSettings'
 * advisorDailyMessages / advisorMonthlyMessages, unless the user has an
 * override (User.advisorDailyMessages / advisorMonthlyMessages; 0 blocks).
 * Each counted user message leaves an AdvisorQuotaEntry, which stays when
 * the conversation is deleted (so deleting conversations never gives
 * messages back); a turn that fails gives its entry back (`refund`). Days
 * and months are Mexico City's.
 */
@Injectable()
export class AdvisorQuotaService {
  constructor(private readonly prisma: PrismaService) {}

  async limits(userId: string): Promise<AdvisorLimits> {
    const [user, settings] = await Promise.all([
      this.prisma.user.findUnique({
        where: { id: userId },
        select: { advisorDailyMessages: true, advisorMonthlyMessages: true },
      }),
      this.prisma.globalSettings.findUnique({
        where: { id: 1 },
        select: { advisorDailyMessages: true, advisorMonthlyMessages: true },
      }),
    ]);
    return {
      daily:
        user?.advisorDailyMessages ??
        settings?.advisorDailyMessages ??
        DEFAULT_ADVISOR_DAILY_MESSAGES,
      monthly:
        user?.advisorMonthlyMessages ??
        settings?.advisorMonthlyMessages ??
        DEFAULT_ADVISOR_MONTHLY_MESSAGES,
    };
  }

  /** What the user has left right now. */
  async status(userId: string, now: Date = new Date()): Promise<AdvisorQuota> {
    const limits = await this.limits(userId);
    const used = await usedMessages(this.prisma, userId, now);
    return quotaOf(limits, used, now);
  }

  /**
   * Takes one message: inside the caller's transaction and holding a
   * per-user lock until it ends (so concurrent turns, on any instance, are
   * checked one after the other), checks there is room and records an
   * AdvisorQuotaEntry for `messageId` (the user message the caller saves in
   * the same transaction). Returns what is left after this message; throws
   * AdvisorQuotaExceeded when there is no room (the month first, its reset
   * is the later one).
   */
  async reserve(
    userId: string,
    tx: Prisma.TransactionClient,
    options: { messageId: string; now?: Date },
  ): Promise<AdvisorQuota> {
    const now = options.now ?? new Date();
    const { limits, used } = await this.checkRoom(userId, tx, now);
    await tx.advisorQuotaEntry.create({
      data: { userId, messageId: options.messageId, createdAt: now },
    });
    return quotaOf(limits, { day: used.day + 1, month: used.month + 1 }, now);
  }

  /**
   * Same check as `reserve`, under the same lock, without taking a message:
   * for turns that don't count (answers to a question block) but must not
   * run once the user has nothing left.
   */
  async ensureRoom(
    userId: string,
    tx: Prisma.TransactionClient,
    now: Date = new Date(),
  ): Promise<void> {
    await this.checkRoom(userId, tx, now);
  }

  /** Gives back the messages of these user message ids (their turn failed). */
  async refund(
    db: Pick<Prisma.TransactionClient, 'advisorQuotaEntry'>,
    messageIds: string[],
  ): Promise<void> {
    if (messageIds.length === 0) return;
    await db.advisorQuotaEntry.deleteMany({
      where: { messageId: { in: messageIds } },
    });
  }

  private async checkRoom(
    userId: string,
    tx: Prisma.TransactionClient,
    now: Date,
  ): Promise<{ limits: AdvisorLimits; used: { day: number; month: number } }> {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`advisor-quota:${userId}`}))`;
    const limits = await this.limits(userId);
    const used = await usedMessages(tx, userId, now);
    const quota = quotaOf(limits, used, now);
    if (quota.monthlyLeft <= 0) {
      throw new AdvisorQuotaExceeded('month', quota.monthlyResetAt);
    }
    if (quota.dailyLeft <= 0) {
      throw new AdvisorQuotaExceeded('day', quota.dailyResetAt);
    }
    return { limits, used };
  }
}

async function usedMessages(
  db: Db,
  userId: string,
  now: Date,
): Promise<{ day: number; month: number }> {
  const { dayStart, monthStart } = periodStarts(now);
  const [day, month] = await Promise.all([
    db.advisorQuotaEntry.count({
      where: { userId, createdAt: { gte: dayStart } },
    }),
    db.advisorQuotaEntry.count({
      where: { userId, createdAt: { gte: monthStart } },
    }),
  ]);
  return { day, month };
}

function quotaOf(
  limits: AdvisorLimits,
  used: { day: number; month: number },
  now: Date,
): AdvisorQuota {
  const { dayReset, monthReset } = periodStarts(now);
  return {
    dailyLimit: limits.daily,
    dailyLeft: Math.max(0, limits.daily - used.day),
    monthlyLimit: limits.monthly,
    monthlyLeft: Math.max(0, limits.monthly - used.month),
    dailyResetAt: dayReset.toISOString(),
    monthlyResetAt: monthReset.toISOString(),
  };
}

/** Starts of today and this month, and of the next ones, in Mexico City (UTC instants). */
export function periodStarts(
  now: Date,
  timeZone: string = DEFAULT_TIME_ZONE,
): { dayStart: Date; dayReset: Date; monthStart: Date; monthReset: Date } {
  const { year, month, day } = wallDate(now, timeZone);
  return {
    dayStart: zonedMidnight(year, month, day, timeZone),
    dayReset: zonedMidnight(year, month, day + 1, timeZone),
    monthStart: zonedMidnight(year, month, 1, timeZone),
    monthReset: zonedMidnight(year, month + 1, 1, timeZone),
  };
}

/** The calendar date of `moment` in `timeZone` (month 0-based). */
function wallDate(
  moment: Date,
  timeZone: string,
): { year: number; month: number; day: number } {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(moment);
  const part = (type: string) =>
    Number(parts.find((p) => p.type === type)?.value);
  return { year: part('year'), month: part('month') - 1, day: part('day') };
}

/** How far `timeZone`'s wall clock is ahead of UTC at `moment` (ms). */
function offsetAt(moment: Date, timeZone: string): number {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone,
    hourCycle: 'h23',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  }).formatToParts(moment);
  const part = (type: string) =>
    Number(parts.find((p) => p.type === type)?.value);
  const wall = Date.UTC(
    part('year'),
    part('month') - 1,
    part('day'),
    part('hour'),
    part('minute'),
    part('second'),
  );
  return wall - Math.floor(moment.getTime() / 1000) * 1000;
}

/**
 * The instant it is midnight of that date in `timeZone` (Date.UTC rolls
 * over day 32 or month 12). Two passes so a day whose offset changes
 * (daylight saving elsewhere) still lands on its own midnight.
 */
function zonedMidnight(
  year: number,
  month: number,
  day: number,
  timeZone: string,
): Date {
  const wall = Date.UTC(year, month, day);
  let instant = wall - offsetAt(new Date(wall), timeZone);
  instant = wall - offsetAt(new Date(instant), timeZone);
  return new Date(instant);
}
