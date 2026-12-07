import { mockDeep, type DeepMockProxy } from 'jest-mock-extended';
import { PrismaService } from '../../services/prisma.service';
import {
  NotFoundError,
  ValidationError,
} from '../../common/exceptions/graphql-error.exception';
import type { PushClient } from './push-client';
import type { PushSenderService } from './push-sender.service';
import {
  PushService,
  TEST_PUSH_DEFAULT_BODY,
  TEST_PUSH_DEFAULT_TITLE,
} from './push.service';

const TOKEN = 'ExponentPushToken[abc123]';

describe('PushService', () => {
  let prisma: DeepMockProxy<PrismaService>;
  let service: PushService;
  let sender: { send: jest.Mock };
  const now = new Date('2026-12-03T18:00:00Z');

  beforeEach(() => {
    prisma = mockDeep<PrismaService>();
    const expo = {
      isExpoPushToken: (token: string) =>
        token.startsWith('ExponentPushToken[') && token.endsWith(']'),
    };
    sender = { send: jest.fn() };
    service = new PushService(
      prisma,
      expo as unknown as PushClient,
      sender as unknown as PushSenderService,
    );
  });

  describe('registerDevice', () => {
    it('upserts by token, moving it to the current user', async () => {
      await expect(
        service.registerDevice(
          'u2',
          { token: ` ${TOKEN} `, platform: 'ios' },
          undefined,
          now,
        ),
      ).resolves.toBe(true);
      const data = {
        userId: 'u2',
        platform: 'ios',
        deviceName: null,
        model: null,
        osVersion: null,
        appVersion: null,
        sessionId: null,
        lastSeenAt: now,
      };
      expect(prisma.pushDevice.upsert).toHaveBeenCalledWith({
        where: { token: TOKEN },
        create: { ...data, token: TOKEN },
        update: data,
      });
    });

    it('keeps what the phone says about itself and its session', async () => {
      await service.registerDevice(
        'u1',
        {
          token: TOKEN,
          platform: 'android',
          deviceName: '  Pixel de Ana ',
          model: 'Pixel 10',
          osVersion: '17',
          appVersion: ' ',
        },
        'session-1',
        now,
      );
      expect(prisma.pushDevice.upsert).toHaveBeenCalledWith(
        expect.objectContaining({
          update: expect.objectContaining({
            deviceName: 'Pixel de Ana',
            model: 'Pixel 10',
            osVersion: '17',
            appVersion: null,
            sessionId: 'session-1',
          }),
        }),
      );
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

  describe('sendTest', () => {
    const devices = [
      { id: 'd1', token: 'ExponentPushToken[a]' },
      { id: 'd2', token: 'ExponentPushToken[b]' },
    ];

    it('sends to every phone, ignoring quiet hours and switches', async () => {
      prisma.pushDevice.findMany.mockResolvedValue(devices as never);
      sender.send.mockResolvedValue([
        { status: 'ok', id: 't1' },
        {
          status: 'error',
          message: 'gone',
          details: { error: 'DeviceNotRegistered' },
        },
      ]);

      await expect(service.sendTest('u1')).resolves.toEqual([
        { deviceId: 'd1', status: 'ok', ticketId: 't1' },
        { deviceId: 'd2', status: 'error', error: 'DeviceNotRegistered' },
      ]);
      expect(prisma.pushDevice.findMany).toHaveBeenCalledWith(
        expect.objectContaining({ where: { userId: 'u1' } }),
      );
      expect(sender.send).toHaveBeenCalledWith([
        expect.objectContaining({
          to: 'ExponentPushToken[a]',
          title: TEST_PUSH_DEFAULT_TITLE,
          body: TEST_PUSH_DEFAULT_BODY,
          data: { type: 'test' },
        }),
        expect.objectContaining({ to: 'ExponentPushToken[b]' }),
      ]);
      expect(prisma.pushDelivery.create).not.toHaveBeenCalled();
    });

    it('sends to one of the user’s phones with the text given', async () => {
      prisma.pushDevice.findMany.mockResolvedValue([devices[0]] as never);
      sender.send.mockResolvedValue([{ status: 'ok', id: 't1' }]);

      await service.sendTest('u1', {
        deviceId: 'd1',
        title: ' Hola ',
        body: 'Prueba',
      });
      expect(prisma.pushDevice.findMany).toHaveBeenCalledWith(
        expect.objectContaining({ where: { userId: 'u1', id: 'd1' } }),
      );
      expect(sender.send).toHaveBeenCalledWith([
        expect.objectContaining({ title: 'Hola', body: 'Prueba' }),
      ]);
    });

    it('404s a phone that is not the user’s', async () => {
      prisma.pushDevice.findMany.mockResolvedValue([]);
      await expect(
        service.sendTest('u1', { deviceId: 'other' }),
      ).rejects.toBeInstanceOf(NotFoundError);
      expect(sender.send).not.toHaveBeenCalled();
    });

    it('returns nothing when the user has no phones', async () => {
      prisma.pushDevice.findMany.mockResolvedValue([]);
      await expect(service.sendTest('u1')).resolves.toEqual([]);
      expect(sender.send).not.toHaveBeenCalled();
    });

    it('refuses a title that is too long', async () => {
      await expect(
        service.sendTest('u1', { title: 'x'.repeat(101) }),
      ).rejects.toBeInstanceOf(ValidationError);
    });
  });

  it('lists the user’s devices without their tokens', async () => {
    prisma.pushDevice.findMany.mockResolvedValue([
      {
        id: 'd1',
        userId: 'u1',
        token: TOKEN,
        platform: 'ios',
        deviceName: 'iPhone',
        model: null,
        osVersion: null,
        appVersion: null,
        sessionId: null,
        createdAt: now,
        lastSeenAt: now,
      },
    ]);
    const [device] = await service.devices('u1');
    expect(device).toMatchObject({ id: 'd1', deviceName: 'iPhone' });
    expect(device).not.toHaveProperty('token');
  });
});
