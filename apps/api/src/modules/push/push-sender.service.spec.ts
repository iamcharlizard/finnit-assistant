import { mockDeep, type DeepMockProxy } from 'jest-mock-extended';
import type { ExpoPushMessage } from 'expo-server-sdk';
import { PrismaService } from '../../services/prisma.service';
import type { PushClient } from './push-client';
import { PushSenderService } from './push-sender.service';

const message = (to: string): ExpoPushMessage => ({ to, title: 't' });

describe('PushSenderService', () => {
  let prisma: DeepMockProxy<PrismaService>;
  let expo: {
    chunkPushNotifications: jest.Mock;
    sendPushNotificationsAsync: jest.Mock;
  };
  let sender: PushSenderService;

  beforeEach(() => {
    prisma = mockDeep<PrismaService>();
    expo = {
      // Chunks of two, to check the order across chunks.
      chunkPushNotifications: jest.fn((m: ExpoPushMessage[]) => {
        const chunks: ExpoPushMessage[][] = [];
        for (let i = 0; i < m.length; i += 2) chunks.push(m.slice(i, i + 2));
        return chunks;
      }),
      sendPushNotificationsAsync: jest.fn(),
    };
    sender = new PushSenderService(prisma, expo as unknown as PushClient);
  });

  it('returns one ticket per message, in order, across chunks', async () => {
    expo.sendPushNotificationsAsync
      .mockResolvedValueOnce([
        { status: 'ok', id: 't1' },
        { status: 'ok', id: 't2' },
      ])
      .mockResolvedValueOnce([{ status: 'ok', id: 't3' }]);

    await expect(
      sender.send([message('a'), message('b'), message('c')]),
    ).resolves.toEqual([
      { status: 'ok', id: 't1' },
      { status: 'ok', id: 't2' },
      { status: 'ok', id: 't3' },
    ]);
    expect(expo.sendPushNotificationsAsync).toHaveBeenCalledTimes(2);
    expect(prisma.pushDevice.deleteMany).not.toHaveBeenCalled();
  });

  it('turns a refused chunk into an error ticket per message', async () => {
    expo.sendPushNotificationsAsync
      .mockRejectedValueOnce(new Error('503'))
      .mockResolvedValueOnce([{ status: 'ok', id: 't3' }]);

    await expect(
      sender.send([message('a'), message('b'), message('c')]),
    ).resolves.toEqual([
      { status: 'error', message: '503' },
      { status: 'error', message: '503' },
      { status: 'ok', id: 't3' },
    ]);
  });

  it('forgets phones Expo says are not registered', async () => {
    expo.sendPushNotificationsAsync.mockResolvedValueOnce([
      {
        status: 'error',
        message: 'gone',
        details: { error: 'DeviceNotRegistered' },
      },
      {
        status: 'error',
        message: 'gone',
        details: {
          error: 'DeviceNotRegistered',
          expoPushToken: 'ExponentPushToken[real]',
        },
      },
    ]);
    prisma.pushDevice.deleteMany.mockResolvedValue({ count: 2 });

    await sender.send([
      message('ExponentPushToken[a]'),
      message('ExponentPushToken[b]'),
    ]);
    expect(prisma.pushDevice.deleteMany).toHaveBeenCalledWith({
      where: {
        token: { in: ['ExponentPushToken[a]', 'ExponentPushToken[real]'] },
      },
    });
  });

  it('keeps phones with other errors', async () => {
    expo.sendPushNotificationsAsync.mockResolvedValueOnce([
      {
        status: 'error',
        message: 'too big',
        details: { error: 'MessageTooBig' },
      },
    ]);
    await sender.send([message('ExponentPushToken[a]')]);
    expect(prisma.pushDevice.deleteMany).not.toHaveBeenCalled();
  });
});
