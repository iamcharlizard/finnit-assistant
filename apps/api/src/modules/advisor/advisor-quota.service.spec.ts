import { mockDeep, DeepMockProxy } from 'jest-mock-extended';
import type { Prisma } from '@finnit/database';
import { PrismaService } from '../../services/prisma.service';
import {
  AdvisorQuotaExceeded,
  AdvisorQuotaService,
  periodStarts,
} from './advisor-quota.service';

type CountArgs = { where: { createdAt: { gte: Date } } };

describe('periodStarts (Mexico City)', () => {
  it('a moment before local midnight belongs to the previous day and month', () => {
    // 2026-11-30 23:59:59 in Mexico City (UTC-6).
    const p = periodStarts(new Date('2026-12-01T05:59:59Z'));
    expect(p.dayStart.toISOString()).toBe('2026-11-30T06:00:00.000Z');
    expect(p.dayReset.toISOString()).toBe('2026-12-01T06:00:00.000Z');
    expect(p.monthStart.toISOString()).toBe('2026-11-01T06:00:00.000Z');
    expect(p.monthReset.toISOString()).toBe('2026-12-01T06:00:00.000Z');
  });

  it('local midnight starts the new day and month', () => {
    const p = periodStarts(new Date('2026-12-01T06:00:00Z'));
    expect(p.dayStart.toISOString()).toBe('2026-12-01T06:00:00.000Z');
    expect(p.dayReset.toISOString()).toBe('2026-12-02T06:00:00.000Z');
    expect(p.monthStart.toISOString()).toBe('2026-12-01T06:00:00.000Z');
    expect(p.monthReset.toISOString()).toBe('2027-01-01T06:00:00.000Z');
  });

  it('rolls over the year end', () => {
    const p = periodStarts(new Date('2027-01-01T03:00:00Z')); // Dec 31, 21:00
    expect(p.dayReset.toISOString()).toBe('2027-01-01T06:00:00.000Z');
    expect(p.monthStart.toISOString()).toBe('2026-12-01T06:00:00.000Z');
  });
});

describe('AdvisorQuotaService', () => {
  let prisma: DeepMockProxy<PrismaService>;
  let tx: DeepMockProxy<Prisma.TransactionClient>;
  let service: AdvisorQuotaService;
  const now = new Date('2026-12-10T18:00:00Z');
  const dayStart = periodStarts(now).dayStart.getTime();

  /** Counts per period: the query's createdAt.gte says which one. */
  const used = (
    db: DeepMockProxy<PrismaService> | DeepMockProxy<Prisma.TransactionClient>,
    day: number,
    month: number,
  ) =>
    db.advisorQuotaEntry.count.mockImplementation(((args: CountArgs) =>
      Promise.resolve(
        args.where.createdAt.gte.getTime() === dayStart ? day : month,
      )) as never);

  const limits = (
    user: { daily: number | null; monthly: number | null } | null,
    global: { daily: number; monthly: number } | null = {
      daily: 30,
      monthly: 300,
    },
  ) => {
    prisma.user.findUnique.mockResolvedValue(
      (user && {
        advisorDailyMessages: user.daily,
        advisorMonthlyMessages: user.monthly,
      }) as never,
    );
    prisma.globalSettings.findUnique.mockResolvedValue(
      (global && {
        advisorDailyMessages: global.daily,
        advisorMonthlyMessages: global.monthly,
      }) as never,
    );
  };

  beforeEach(() => {
    prisma = mockDeep<PrismaService>();
    tx = mockDeep<Prisma.TransactionClient>();
    service = new AdvisorQuotaService(prisma);
  });

  it('uses the global limits when the user has no override', async () => {
    limits({ daily: null, monthly: null });
    used(prisma, 4, 40);
    await expect(service.status('u1', now)).resolves.toEqual({
      dailyLimit: 30,
      dailyLeft: 26,
      monthlyLimit: 300,
      monthlyLeft: 260,
      dailyResetAt: '2026-12-11T06:00:00.000Z',
      monthlyResetAt: '2027-01-01T06:00:00.000Z',
    });
  });

  it('counts quota entries (kept when conversations are deleted) since the local day and month started', async () => {
    limits({ daily: null, monthly: null });
    used(prisma, 0, 0);
    await service.status('u1', now);
    const wheres = prisma.advisorQuotaEntry.count.mock.calls.map(
      ([args]) => args?.where,
    );
    expect(wheres).toEqual([
      {
        userId: 'u1',
        createdAt: { gte: new Date('2026-12-10T06:00:00.000Z') },
      },
      {
        userId: 'u1',
        createdAt: { gte: new Date('2026-12-01T06:00:00.000Z') },
      },
    ]);
    expect(prisma.advisorMessage.count).not.toHaveBeenCalled();
  });

  it('a user override wins; 0 blocks', async () => {
    limits({ daily: 0, monthly: 50 });
    used(tx, 0, 0);
    await expect(
      service.reserve('u1', tx, { messageId: 'mu', now }),
    ).rejects.toMatchObject({
      period: 'day',
      resetAt: '2026-12-11T06:00:00.000Z',
    });
  });

  it('falls back to the defaults without a settings row', async () => {
    limits(null, null);
    used(prisma, 0, 0);
    const quota = await service.status('u1', now);
    expect([quota.dailyLimit, quota.monthlyLimit]).toEqual([30, 300]);
  });

  it('reserves inside the transaction with a per-user lock and returns what is left after it', async () => {
    limits({ daily: null, monthly: null });
    used(tx, 29, 100);
    const quota = await service.reserve('u1', tx, { messageId: 'mu', now });
    expect(tx.$executeRaw).toHaveBeenCalledTimes(1);
    expect(tx.advisorQuotaEntry.count).toHaveBeenCalled();
    expect(prisma.advisorQuotaEntry.count).not.toHaveBeenCalled();
    expect(tx.advisorQuotaEntry.create).toHaveBeenCalledWith({
      data: { userId: 'u1', messageId: 'mu', createdAt: now },
    });
    expect([quota.dailyLeft, quota.monthlyLeft]).toEqual([0, 199]);
  });

  it('records no entry when there is no room', async () => {
    limits({ daily: null, monthly: null });
    used(tx, 30, 100);
    await expect(
      service.reserve('u1', tx, { messageId: 'mu', now }),
    ).rejects.toBeInstanceOf(AdvisorQuotaExceeded);
    expect(tx.advisorQuotaEntry.create).not.toHaveBeenCalled();
  });

  it('ensureRoom checks under the same lock without taking a message', async () => {
    limits({ daily: null, monthly: null });
    used(tx, 29, 100);
    await expect(service.ensureRoom('u1', tx, now)).resolves.toBeUndefined();
    expect(tx.$executeRaw).toHaveBeenCalledTimes(1);
    expect(tx.advisorQuotaEntry.create).not.toHaveBeenCalled();
    used(tx, 30, 100);
    await expect(service.ensureRoom('u1', tx, now)).rejects.toMatchObject({
      period: 'day',
    });
    limits({ daily: 30, monthly: 10 });
    used(tx, 0, 10);
    await expect(service.ensureRoom('u1', tx, now)).rejects.toMatchObject({
      period: 'month',
    });
  });

  it('refund deletes the entries of those user messages', async () => {
    await service.refund(tx, ['mu']);
    expect(tx.advisorQuotaEntry.deleteMany).toHaveBeenCalledWith({
      where: { messageId: { in: ['mu'] } },
    });
    tx.advisorQuotaEntry.deleteMany.mockClear();
    await service.refund(tx, []);
    expect(tx.advisorQuotaEntry.deleteMany).not.toHaveBeenCalled();
  });

  it('refuses at the daily limit', async () => {
    limits({ daily: null, monthly: null });
    used(tx, 30, 100);
    const error = await service
      .reserve('u1', tx, { messageId: 'mu', now })
      .catch((e: unknown) => e);
    expect(error).toBeInstanceOf(AdvisorQuotaExceeded);
    expect(error).toMatchObject({
      period: 'day',
      resetAt: '2026-12-11T06:00:00.000Z',
    });
  });

  it('reports the month when its limit is hit before the day', async () => {
    limits({ daily: 30, monthly: 10 });
    used(tx, 2, 10);
    await expect(
      service.reserve('u1', tx, { messageId: 'mu', now }),
    ).rejects.toMatchObject({
      period: 'month',
      resetAt: '2027-01-01T06:00:00.000Z',
    });
  });
});
