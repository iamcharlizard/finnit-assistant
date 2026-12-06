import { mockDeep, type DeepMockProxy } from 'jest-mock-extended';
import type { UserSession } from '@finnit/database';
import { PrismaService } from '../../services/prisma.service';
import { NotFoundError } from '../../common/exceptions/graphql-error.exception';
import {
  isSessionActive,
  SESSION_TTL_MS,
  SessionsService,
} from './sessions.service';

const NOW = new Date('2026-12-06T18:00:00Z');
const user = { id: 'u1', tokenVersion: 2, disabledAt: null };

const session = (overrides: Partial<UserSession> = {}) =>
  ({
    userId: 'u1',
    tokenVersion: 2,
    revokedAt: null,
    expiresAt: new Date(NOW.getTime() + 1000),
    ...overrides,
  }) as UserSession;

describe('isSessionActive', () => {
  it('accepts an open session of the user', () => {
    expect(isSessionActive(session(), user, NOW)).toBe(true);
  });

  it.each([
    ['revoked', session({ revokedAt: NOW }), user],
    ['expired', session({ expiresAt: NOW }), user],
    ['of another user', session({ userId: 'u2' }), user],
    ['from an older token version', session({ tokenVersion: 1 }), user],
    ['of a disabled user', session(), { ...user, disabledAt: NOW }],
  ])('refuses a session %s', (_label, s, u) => {
    expect(isSessionActive(s, u, NOW)).toBe(false);
  });
});

describe('SessionsService', () => {
  let prisma: DeepMockProxy<PrismaService>;
  let service: SessionsService;

  beforeEach(() => {
    prisma = mockDeep<PrismaService>();
    service = new SessionsService(prisma);
  });

  it('starts a session with the client data and a 7-day life', async () => {
    await service.start(
      user,
      {
        client: 'ios',
        deviceName: 'iPhone de Ana',
        appVersion: '1.4.0 (52)',
        ip: '10.0.0.1',
      },
      NOW,
    );
    expect(prisma.userSession.create).toHaveBeenCalledWith({
      data: {
        userId: 'u1',
        tokenVersion: 2,
        client: 'ios',
        deviceName: 'iPhone de Ana',
        userAgent: null,
        ip: '10.0.0.1',
        appVersion: '1.4.0 (52)',
        lastSeenAt: NOW,
        expiresAt: new Date(NOW.getTime() + SESSION_TTL_MS),
      },
    });
  });

  it('slides the session on touch, keeping what the client doesn’t send', async () => {
    await service.touch('s1', { client: 'ios', ip: '10.0.0.2' }, NOW);
    expect(prisma.userSession.update).toHaveBeenCalledWith({
      where: { id: 's1' },
      data: {
        lastSeenAt: NOW,
        expiresAt: new Date(NOW.getTime() + SESSION_TTL_MS),
        ip: '10.0.0.2',
      },
    });
  });

  it('lists the open sessions with their devices', async () => {
    prisma.userSession.findMany.mockResolvedValue([{ id: 's1' }] as never);
    await expect(service.active(user, NOW)).resolves.toEqual([{ id: 's1' }]);
    expect(prisma.userSession.findMany).toHaveBeenCalledWith({
      where: {
        userId: 'u1',
        revokedAt: null,
        expiresAt: { gt: NOW },
        tokenVersion: 2,
      },
      include: { pushDevices: { orderBy: { lastSeenAt: 'desc' } } },
      orderBy: { lastSeenAt: 'desc' },
    });
  });

  it('lists nothing for a disabled user', async () => {
    prisma.userSession.findMany.mockResolvedValue([{ id: 's1' }] as never);
    await expect(
      service.active({ ...user, disabledAt: NOW }, NOW),
    ).resolves.toEqual([]);
  });

  describe('revoke', () => {
    it('ends the session and deletes the phones it registered', async () => {
      prisma.userSession.findFirst.mockResolvedValue({
        id: 's1',
        revokedAt: null,
      } as never);
      await expect(service.revoke('u1', 's1', NOW)).resolves.toBe(true);
      expect(prisma.pushDevice.deleteMany).toHaveBeenCalledWith({
        where: { sessionId: 's1', userId: 'u1' },
      });
      expect(prisma.userSession.update).toHaveBeenCalledWith({
        where: { id: 's1' },
        data: { revokedAt: NOW },
      });
      expect(prisma.$transaction).toHaveBeenCalled();
    });

    it('does nothing more for a session already ended', async () => {
      prisma.userSession.findFirst.mockResolvedValue({
        id: 's1',
        revokedAt: NOW,
      } as never);
      await expect(service.revoke('u1', 's1')).resolves.toBe(true);
      expect(prisma.$transaction).not.toHaveBeenCalled();
    });

    it('404s another user’s session', async () => {
      prisma.userSession.findFirst.mockResolvedValue(null);
      await expect(service.revoke('u1', 's9')).rejects.toBeInstanceOf(
        NotFoundError,
      );
      expect(prisma.userSession.findFirst).toHaveBeenCalledWith(
        expect.objectContaining({ where: { id: 's9', userId: 'u1' } }),
      );
    });
  });
});
