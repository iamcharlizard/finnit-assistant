import 'reflect-metadata';
import { mockDeep, DeepMockProxy } from 'jest-mock-extended';
import {
  NotificationType,
  SupportRequestStatus,
  SupportTopic,
  type SupportRequest as SupportRow,
} from '@finnit/database';
import { GUARDS_METADATA } from '@nestjs/common/constants';
import { PrismaService } from '../../services/prisma.service';
import {
  NotFoundError,
  ValidationError,
} from '../../common/exceptions/graphql-error.exception';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { AdminGuard } from '../../common/guards/admin.guard';
import { GqlThrottlerGuard } from '../../common/throttling/gql-throttler.guard';
import { SupportService } from './support.service';
import { SupportResolver } from './support.resolver';

const NOW = new Date('2026-12-03T18:00:00.000Z');

function row(overrides: Partial<SupportRow> = {}): SupportRow {
  return {
    id: 'sr-1',
    name: 'Ada Lovelace',
    email: 'ada@example.com',
    topic: SupportTopic.banks,
    message: 'My bank does not sync.',
    status: SupportRequestStatus.new,
    internalNote: null,
    userId: null,
    locale: 'es',
    createdAt: NOW,
    updatedAt: NOW,
    ...overrides,
  };
}

describe('SupportService', () => {
  let prisma: DeepMockProxy<PrismaService>;
  let service: SupportService;

  beforeEach(() => {
    prisma = mockDeep<PrismaService>();
    service = new SupportService(prisma);
    prisma.supportRequest.create.mockResolvedValue(row());
    prisma.user.findMany.mockResolvedValue([]);
  });

  describe('create', () => {
    const valid = {
      name: '  Ada   Lovelace ',
      email: ' Ada@Example.COM ',
      topic: SupportTopic.banks,
      message: '  My bank does not sync.\n\nSince Monday.  ',
      locale: 'es' as const,
    };

    it('stores the request trimmed, with the email lowercased', async () => {
      const result = await service.create(valid);
      expect(result).toEqual({ ok: true });
      expect(prisma.supportRequest.create).toHaveBeenCalledWith({
        data: {
          name: 'Ada Lovelace',
          email: 'ada@example.com',
          topic: SupportTopic.banks,
          message: 'My bank does not sync.\n\nSince Monday.',
          locale: 'es',
          userId: null,
        },
      });
    });

    it('links the request to the user with that email', async () => {
      prisma.user.findFirst.mockResolvedValue({ id: 'u-1' } as never);
      await service.create(valid);
      expect(prisma.user.findFirst).toHaveBeenCalledWith({
        where: { email: { equals: 'ada@example.com', mode: 'insensitive' } },
        select: { id: true },
      });
      expect(prisma.supportRequest.create).toHaveBeenCalledWith({
        data: expect.objectContaining({ userId: 'u-1' }),
      });
    });

    it('drops an unknown locale', async () => {
      await service.create({ ...valid, locale: 'fr' as never });
      expect(prisma.supportRequest.create).toHaveBeenCalledWith({
        data: expect.objectContaining({ locale: null }),
      });
    });

    it.each([
      ['an empty name', { name: '   ' }],
      ['a long name', { name: 'a'.repeat(121) }],
      ['an invalid email', { email: 'not-an-email' }],
      ['an unknown topic', { topic: 'refunds' as SupportTopic }],
      ['an empty message', { message: ' \n ' }],
      ['a message over 4000 characters', { message: 'a'.repeat(4001) }],
    ])('rejects %s without touching the database', async (_, change) => {
      await expect(service.create({ ...valid, ...change })).rejects.toThrow(
        ValidationError,
      );
      expect(prisma.supportRequest.create).not.toHaveBeenCalled();
      expect(prisma.notification.createMany).not.toHaveBeenCalled();
    });

    it('notifies every active admin in their language', async () => {
      prisma.user.findMany.mockResolvedValue([
        { id: 'admin-es', locale: 'es' },
        { id: 'admin-en', locale: 'en' },
      ] as never);
      await service.create(valid);

      expect(prisma.user.findMany).toHaveBeenCalledWith({
        where: { role: 'admin', disabledAt: null, deletionRequestedAt: null },
        select: { id: true, locale: true },
      });
      const { data } = prisma.notification.createMany.mock.calls[0][0] as {
        data: Record<string, unknown>[];
      };
      expect(data).toEqual([
        expect.objectContaining({
          userId: 'admin-es',
          type: NotificationType.support_request,
          title: 'Nueva solicitud de soporte',
          message: 'Ada Lovelace escribió sobre bancos.',
          status: 'sent',
          relatedEntityId: 'sr-1',
          relatedEntityType: 'support_request',
        }),
        expect.objectContaining({
          userId: 'admin-en',
          title: 'New support request',
          message: 'Ada Lovelace wrote about banks.',
        }),
      ]);
    });

    it('creates no notifications when there are no admins', async () => {
      await service.create(valid);
      expect(prisma.notification.createMany).not.toHaveBeenCalled();
    });

    it('keeps the request when notifying the admins fails', async () => {
      prisma.user.findMany.mockRejectedValue(new Error('db down'));
      await expect(service.create(valid)).resolves.toEqual({ ok: true });
      expect(prisma.supportRequest.create).toHaveBeenCalled();
    });
  });

  describe('list', () => {
    it('filters by status and topic, newest first', async () => {
      prisma.supportRequest.findMany.mockResolvedValue([row()]);
      prisma.supportRequest.count.mockResolvedValue(1);
      const page = await service.list({
        first: 10,
        status: SupportRequestStatus.new,
        topic: SupportTopic.banks,
      });
      const where = {
        status: SupportRequestStatus.new,
        topic: SupportTopic.banks,
      };
      expect(prisma.supportRequest.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where,
          orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
          take: 11,
        }),
      );
      expect(prisma.supportRequest.count).toHaveBeenCalledWith({ where });
      expect(page.totalCount).toBe(1);
      expect(page.edges[0].node).toEqual(
        expect.objectContaining({ id: 'sr-1', internalNote: undefined }),
      );
      expect(page.pageInfo.hasNextPage).toBe(false);
    });

    it('lists everything without filters', async () => {
      prisma.supportRequest.findMany.mockResolvedValue([]);
      prisma.supportRequest.count.mockResolvedValue(0);
      await service.list({});
      expect(prisma.supportRequest.count).toHaveBeenCalledWith({ where: {} });
    });
  });

  describe('update', () => {
    beforeEach(() => {
      prisma.supportRequest.findUnique.mockResolvedValue({
        id: 'sr-1',
      } as never);
    });

    it('changes the status and keeps the note trimmed', async () => {
      prisma.supportRequest.update.mockResolvedValue(
        row({
          status: SupportRequestStatus.in_progress,
          internalNote: 'Asked for a screenshot',
        }),
      );
      const result = await service.update('sr-1', {
        status: SupportRequestStatus.in_progress,
        internalNote: '  Asked for a screenshot ',
      });
      expect(prisma.supportRequest.update).toHaveBeenCalledWith({
        where: { id: 'sr-1' },
        data: {
          status: SupportRequestStatus.in_progress,
          internalNote: 'Asked for a screenshot',
        },
      });
      expect(result.status).toBe(SupportRequestStatus.in_progress);
      expect(result.internalNote).toBe('Asked for a screenshot');
    });

    it('clears the note with an empty text and leaves the status alone', async () => {
      prisma.supportRequest.update.mockResolvedValue(row());
      await service.update('sr-1', { internalNote: '   ' });
      expect(prisma.supportRequest.update).toHaveBeenCalledWith({
        where: { id: 'sr-1' },
        data: { internalNote: null },
      });
    });

    it('answers NOT_FOUND for an unknown request', async () => {
      prisma.supportRequest.findUnique.mockResolvedValue(null);
      await expect(
        service.update('nope', { status: SupportRequestStatus.resolved }),
      ).rejects.toThrow(NotFoundError);
      expect(prisma.supportRequest.update).not.toHaveBeenCalled();
    });

    it('rejects a note over 4000 characters', async () => {
      await expect(
        service.update('sr-1', { internalNote: 'a'.repeat(4001) }),
      ).rejects.toThrow(ValidationError);
    });
  });
});

describe('SupportResolver guards', () => {
  const guardsOf = (method: keyof SupportResolver) =>
    Reflect.getMetadata(
      GUARDS_METADATA,
      SupportResolver.prototype[method],
    ) as unknown[];
  const throttleOf = (method: keyof SupportResolver, name: string) =>
    Reflect.getMetadata(
      `THROTTLER:LIMIT${name}`,
      SupportResolver.prototype[method],
    ) as number | undefined;

  it('rate-limits the public form per IP and per email', () => {
    expect(guardsOf('createSupportRequest')).toEqual([GqlThrottlerGuard]);
    expect(throttleOf('createSupportRequest', 'ip')).toBe(5);
    expect(throttleOf('createSupportRequest', 'account')).toBe(3);
  });

  it('keeps the list and the update to admins', () => {
    expect(guardsOf('supportRequests')).toEqual([JwtAuthGuard, AdminGuard]);
    expect(guardsOf('updateSupportRequest')).toEqual([
      JwtAuthGuard,
      AdminGuard,
    ]);
  });
});
