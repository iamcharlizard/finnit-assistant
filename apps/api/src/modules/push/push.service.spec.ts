import { mockDeep, type DeepMockProxy } from 'jest-mock-extended';
import { PrismaService } from '../../services/prisma.service';
import { ValidationError } from '../../common/exceptions/graphql-error.exception';
import type { PushClient } from './push-client';
import { PushService } from './push.service';

const TOKEN = 'ExponentPushToken[abc123]';

describe('PushService', () => {
  let prisma: DeepMockProxy<PrismaService>;
  let service: PushService;
  const now = new Date('2026-12-03T18:00:00Z');

  beforeEach(() => {
    prisma = mockDeep<PrismaService>();
    const expo = {
      isExpoPushToken: (token: string) =>
        token.startsWith('ExponentPushToken[') && token.endsWith(']'),
    };
    service = new PushService(prisma, expo as unknown as PushClient);
  });

  describe('registerDevice', () => {
    it('upserts by token, moving it to the current user', async () => {
      await expect(
        service.registerDevice(
          'u2',
          { token: ` ${TOKEN} `, platform: 'ios' },
          now,
        ),
      ).resolves.toBe(true);
      expect(prisma.pushDevice.upsert).toHaveBeenCalledWith({
        where: { token: TOKEN },
        create: {
          userId: 'u2',
          token: TOKEN,
          platform: 'ios',
          lastSeenAt: now,
        },
        update: { userId: 'u2', platform: 'ios', lastSeenAt: now },
      });
    });

    it('refuses what is not an Expo push token', async () => {
      await expect(
        service.registerDevice('u1', { token: 'nope', platform: 'ios' }),
      ).rejects.toBeInstanceOf(ValidationError);
      expect(prisma.pushDevice.upsert).not.toHaveBeenCalled();
    });

    it('refuses other platforms', async () => {
      await expect(
        service.registerDevice('u1', { token: TOKEN, platform: 'web' }),
      ).rejects.toBeInstanceOf(ValidationError);
      expect(prisma.pushDevice.upsert).not.toHaveBeenCalled();
    });
  });

  it('unregisterDevice deletes only the current user’s token', async () => {
    await expect(service.unregisterDevice('u1', TOKEN)).resolves.toBe(true);
    expect(prisma.pushDevice.deleteMany).toHaveBeenCalledWith({
      where: { token: TOKEN, userId: 'u1' },
    });
  });

  it('reads the preferences', async () => {
    prisma.user.findUnique.mockResolvedValue({
      pushCards: true,
      pushPayments: false,
      pushBanks: true,
      pushMovements: false,
      pushSupport: true,
    } as never);
    await expect(service.preferences('u1')).resolves.toEqual({
      cards: true,
      payments: false,
      banks: true,
      movements: false,
      support: true,
    });
  });

  it('updates only the groups given', async () => {
    prisma.user.update.mockResolvedValue({
      pushCards: true,
      pushPayments: true,
      pushBanks: false,
      pushMovements: true,
      pushSupport: false,
    } as never);
    await expect(
      service.updatePreferences('u1', {
        banks: false,
        cards: undefined,
        support: false,
      }),
    ).resolves.toEqual({
      cards: true,
      payments: true,
      banks: false,
      movements: true,
      support: false,
    });
    expect(prisma.user.update).toHaveBeenCalledWith({
      where: { id: 'u1' },
      data: { pushBanks: false, pushSupport: false },
      select: {
        pushCards: true,
        pushPayments: true,
        pushBanks: true,
        pushMovements: true,
        pushSupport: true,
      },
    });
  });
});
