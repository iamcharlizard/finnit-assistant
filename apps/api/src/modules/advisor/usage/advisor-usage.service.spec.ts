import { mockDeep, DeepMockProxy } from 'jest-mock-extended';
import { PrismaService } from '../../../services/prisma.service';
import { ValidationError } from '../../../common/exceptions/graphql-error.exception';
import { AdvisorUsageService, usageMonth } from './advisor-usage.service';

type GroupArgs = { by: string[]; where: { status?: unknown } };

const NOW = new Date('2026-12-01T05:00:00Z'); // Nov 30, 23:00 in Mexico City

describe('usageMonth', () => {
  it('defaults to the current month in Mexico City', () => {
    const m = usageMonth(undefined, NOW);
    expect(m.month).toBe('2026-11');
    expect(m.start.toISOString()).toBe('2026-11-01T06:00:00.000Z');
    expect(m.end.toISOString()).toBe('2026-12-01T06:00:00.000Z');
  });

  it('takes a YYYY-MM month', () => {
    const m = usageMonth('2027-01', NOW);
    expect(m.start.toISOString()).toBe('2027-01-01T06:00:00.000Z');
    expect(m.end.toISOString()).toBe('2027-02-01T06:00:00.000Z');
  });

  it('refuses anything else', () => {
    expect(() => usageMonth('2026-13', NOW)).toThrow(ValidationError);
    expect(() => usageMonth('2026-1', NOW)).toThrow(ValidationError);
  });
});

describe('AdvisorUsageService', () => {
  let prisma: DeepMockProxy<PrismaService>;
  let service: AdvisorUsageService;
  const last = new Date('2026-11-20T10:00:00Z');

  beforeEach(() => {
    prisma = mockDeep<PrismaService>();
    service = new AdvisorUsageService(prisma);
    prisma.advisorQuotaEntry.count.mockResolvedValue(7);
    prisma.advisorUsage.aggregate.mockResolvedValue({
      _count: { _all: 12 },
      _sum: { inputTokens: 9000, outputTokens: 1200, cachedTokens: 3000 },
      _avg: { latencyMs: 1234.6 },
    } as never);
    prisma.advisorUsage.count.mockResolvedValue(2);
    prisma.advisorUsage.groupBy.mockImplementation(((args: GroupArgs) => {
      if (args.by.includes('userId')) {
        return Promise.resolve([
          {
            userId: 'b',
            _count: { _all: 4 },
            _sum: { inputTokens: 1000, outputTokens: 200 },
            _max: { createdAt: last },
          },
          {
            userId: 'a',
            _count: { _all: 6 },
            _sum: { inputTokens: 7000, outputTokens: 800 },
            _max: { createdAt: last },
          },
          {
            userId: 'c',
            _count: { _all: 2 },
            _sum: { inputTokens: 1000, outputTokens: 200 },
            _max: { createdAt: last },
          },
        ]);
      }
      if (args.where.status) {
        return Promise.resolve([
          { provider: 'openai', modelId: 'gpt', _count: { _all: 2 } },
        ]);
      }
      return Promise.resolve([
        {
          provider: 'openai',
          modelId: 'gpt',
          _count: { _all: 3 },
          _sum: { inputTokens: 1000, outputTokens: 100, cachedTokens: 0 },
        },
        {
          provider: 'anthropic',
          modelId: 'claude',
          _count: { _all: 9 },
          _sum: { inputTokens: 8000, outputTokens: 1100, cachedTokens: 3000 },
        },
      ]);
    }) as never);
    prisma.advisorQuotaEntry.groupBy.mockResolvedValue([
      { userId: 'a', _count: { _all: 4 } },
      { userId: 'b', _count: { _all: 2 } },
      { userId: 'd', _count: { _all: 1 } }, // counted, no calls logged
    ] as never);
    prisma.user.findMany.mockImplementation(((args: {
      where: { id: { in: string[] } };
    }) =>
      Promise.resolve(
        args.where.id.in.map((id) => ({
          id,
          name: `User ${id}`,
          email: `${id}@x.mx`,
        })),
      )) as never);
  });

  it('adds up the month, per model and per user', async () => {
    const s = await service.summary(undefined, undefined, undefined, NOW);
    expect(s.month).toBe('2026-11');
    expect(s.totals).toEqual({
      messages: 7,
      calls: 12,
      inputTokens: 9000,
      outputTokens: 1200,
      cachedTokens: 3000,
      errors: 2,
      averageLatencyMs: 1235,
    });
    expect(s.models.map((m) => [m.modelId, m.errors])).toEqual([
      ['claude', 0],
      ['gpt', 2],
    ]);
    expect(s.users.totalCount).toBe(4);
    expect(s.users.edges.map((e) => e.node.userId)).toEqual([
      'a',
      'b',
      'c',
      'd',
    ]);
    expect(s.users.edges[0].node).toMatchObject({
      name: 'User a',
      email: 'a@x.mx',
      messages: 4,
      calls: 6,
      inputTokens: 7000,
      outputTokens: 800,
      lastUsedAt: last,
    });
    expect(s.users.edges[3].node).toMatchObject({ messages: 1, calls: 0 });

    const where = prisma.advisorQuotaEntry.count.mock.calls[0][0]?.where;
    expect(where).toEqual({
      createdAt: {
        gte: new Date('2026-11-01T06:00:00Z'),
        lt: new Date('2026-12-01T06:00:00Z'),
      },
    });
  });

  it('pages the users with a keyset cursor (ties by user id)', async () => {
    const p1 = await service.summary('2026-11', 2, undefined, NOW);
    expect(p1.users.edges.map((e) => e.node.userId)).toEqual(['a', 'b']);
    expect(p1.users.pageInfo.hasNextPage).toBe(true);
    const p2 = await service.summary(
      '2026-11',
      2,
      p1.users.pageInfo.endCursor,
      NOW,
    );
    expect(p2.users.edges.map((e) => e.node.userId)).toEqual(['c', 'd']);
    expect(p2.users.pageInfo).toMatchObject({
      hasNextPage: false,
      hasPreviousPage: true,
    });
  });

  it('caps the page size', async () => {
    const s = await service.summary(undefined, 10_000, undefined, NOW);
    expect(s.users.edges).toHaveLength(4);
    expect(prisma.user.findMany).toHaveBeenCalledTimes(1);
  });

  it('refuses a broken cursor', async () => {
    await expect(
      service.summary(undefined, 2, 'bm9wZQ', NOW),
    ).rejects.toBeInstanceOf(ValidationError);
  });

  it('answers an empty month without looking up users', async () => {
    prisma.advisorQuotaEntry.count.mockResolvedValue(0);
    prisma.advisorUsage.aggregate.mockResolvedValue({
      _count: { _all: 0 },
      _sum: { inputTokens: null, outputTokens: null, cachedTokens: null },
      _avg: { latencyMs: null },
    } as never);
    prisma.advisorUsage.count.mockResolvedValue(0);
    prisma.advisorUsage.groupBy.mockResolvedValue([] as never);
    prisma.advisorQuotaEntry.groupBy.mockResolvedValue([] as never);
    const s = await service.summary('2026-10', undefined, undefined, NOW);
    expect(s.totals.averageLatencyMs).toBeNull();
    expect(s.totals.inputTokens).toBe(0);
    expect(s.users).toMatchObject({ edges: [], totalCount: 0 });
    expect(prisma.user.findMany).not.toHaveBeenCalled();
  });
});
