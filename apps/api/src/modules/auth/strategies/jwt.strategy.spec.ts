import { UnauthorizedException } from '@nestjs/common';
import { mockDeep, DeepMockProxy } from 'jest-mock-extended';
import { UserRole, type User as UserRow } from '@finnit/database';
import { PrismaService } from '../../../services/prisma.service';
import { JwtStrategy } from './jwt.strategy';
import { syncFields } from '../../../../test/utils/sync-fields';

const userRow = (overrides: Partial<UserRow> = {}): UserRow => ({
  ...syncFields,
  id: 'user-1',
  name: 'Test User',
  email: 'test@example.com',
  passwordHash: 'salt:hash',
  role: UserRole.user,
  isMaster: false,
  googleSubject: null,
  appleSubject: null,
  deletionRequestedAt: null,
  deleteAfter: null,
  pushCards: true,
  pushPayments: true,
  pushBanks: true,
  pushMovements: true,
  pushSupport: true,
  disabledAt: null,
  lastLoginAt: null,
  locale: 'es',
  tokenVersion: 2,
  googlePictureUrl: null,
  avatarKey: null,
  avatarUpdatedAt: null,
  privacyPinHash: null,
  privacyPinVersion: 0,
  privacyPinFailedAttempts: 0,
  privacyPinLockedUntil: null,
  advisorConsentAt: null,
  advisorDailyMessages: null,
  advisorMonthlyMessages: null,
  savingsTargetPct: null,
  onboardingGuidesSeen: [],
  onboardingGuidesSkipped: [],
  onboardingChecklistHiddenAt: null,
  onboardingWelcomeSeenAt: null,
  invitedById: null,
  createdAt: new Date('2024-01-01'),
  updatedAt: new Date('2024-01-01'),
  ...overrides,
});

describe('JwtStrategy', () => {
  let prisma: DeepMockProxy<PrismaService>;
  let strategy: JwtStrategy;

  beforeEach(() => {
    prisma = mockDeep<PrismaService>();
    strategy = new JwtStrategy(prisma);
  });

  it('returns the user for a current session', async () => {
    const user = userRow();
    prisma.user.findUnique.mockResolvedValue(user);

    await expect(
      strategy.validate(undefined, {
        sub: 'user-1',
        email: user.email,
        ver: 2,
      }),
    ).resolves.toBe(user);
    expect(prisma.user.findUnique).toHaveBeenCalledWith({
      where: { id: 'user-1' },
    });
  });

  it('accepts tokens without `ver` while the user is on version 0', async () => {
    prisma.user.findUnique.mockResolvedValue(userRow({ tokenVersion: 0 }));

    await expect(
      strategy.validate(undefined, {
        sub: 'user-1',
        email: 'test@example.com',
      }),
    ).resolves.toMatchObject({ id: 'user-1' });
  });

  it('rejects a disabled user', async () => {
    prisma.user.findUnique.mockResolvedValue(
      userRow({ disabledAt: new Date() }),
    );

    await expect(
      strategy.validate(undefined, {
        sub: 'user-1',
        email: 'test@example.com',
        ver: 2,
      }),
    ).rejects.toThrow(UnauthorizedException);
  });

  it('rejects a token with a stale version', async () => {
    prisma.user.findUnique.mockResolvedValue(userRow({ tokenVersion: 3 }));

    await expect(
      strategy.validate(undefined, {
        sub: 'user-1',
        email: 'test@example.com',
        ver: 2,
      }),
    ).rejects.toThrow(UnauthorizedException);
  });

  it('rejects a missing user', async () => {
    prisma.user.findUnique.mockResolvedValue(null);

    await expect(
      strategy.validate(undefined, {
        sub: 'gone',
        email: 'x@example.com',
        ver: 0,
      }),
    ).rejects.toThrow(UnauthorizedException);
  });

  it.each(['refresh', 'reset'])(
    'rejects a %s token without querying',
    async (typ) => {
      await expect(
        strategy.validate(undefined, {
          sub: 'user-1',
          email: 'test@example.com',
          ver: 2,
          typ,
        }),
      ).rejects.toThrow(UnauthorizedException);
      expect(prisma.user.findUnique).not.toHaveBeenCalled();
    },
  );

  it('accepts an access token', async () => {
    prisma.user.findUnique.mockResolvedValue(userRow());

    await expect(
      strategy.validate(undefined, {
        sub: 'user-1',
        email: 'test@example.com',
        ver: 2,
        typ: 'access',
      }),
    ).resolves.toMatchObject({ id: 'user-1' });
  });

  it('rejects a token without subject without querying', async () => {
    await expect(
      strategy.validate(undefined, { email: 'x@example.com' } as never),
    ).rejects.toThrow(UnauthorizedException);
    expect(prisma.user.findUnique).not.toHaveBeenCalled();
  });

  describe('tokens with a session (sid)', () => {
    const sessionRow = (
      overrides: Record<string, unknown> = {},
      user = userRow(),
    ) =>
      ({
        id: 'session-1',
        userId: 'user-1',
        tokenVersion: 2,
        revokedAt: null,
        expiresAt: new Date(Date.now() + 60_000),
        user,
        ...overrides,
      }) as never;
    const payload = {
      sub: 'user-1',
      email: 'test@example.com',
      ver: 2,
      typ: 'access',
      sid: 'session-1',
    };

    it('loads the session with its user and keeps its id on the request', async () => {
      const user = userRow();
      prisma.userSession.findUnique.mockResolvedValue(sessionRow({}, user));
      const req: { authSessionId?: string } = {};

      await expect(strategy.validate(req, payload)).resolves.toBe(user);
      expect(prisma.userSession.findUnique).toHaveBeenCalledWith({
        where: { id: 'session-1' },
        include: { user: true },
      });
      expect(prisma.user.findUnique).not.toHaveBeenCalled();
      expect(req.authSessionId).toBe('session-1');
    });

    it.each([
      ['revoked', { revokedAt: new Date() }],
      ['expired', { expiresAt: new Date(Date.now() - 1000) }],
      ['from an older token version', { tokenVersion: 1 }],
    ])('rejects a %s session at once', async (_label, overrides) => {
      prisma.userSession.findUnique.mockResolvedValue(sessionRow(overrides));
      const req: { authSessionId?: string } = {};

      await expect(strategy.validate(req, payload)).rejects.toThrow(
        UnauthorizedException,
      );
      expect(req.authSessionId).toBeUndefined();
    });

    it('rejects a session that no longer exists', async () => {
      prisma.userSession.findUnique.mockResolvedValue(null);
      await expect(strategy.validate(undefined, payload)).rejects.toThrow(
        UnauthorizedException,
      );
    });

    it('rejects the session of a disabled user', async () => {
      prisma.userSession.findUnique.mockResolvedValue(
        sessionRow({}, userRow({ disabledAt: new Date() })),
      );
      await expect(strategy.validate(undefined, payload)).rejects.toThrow(
        UnauthorizedException,
      );
    });
  });
});
