import { mockDeep, type DeepMockProxy } from 'jest-mock-extended';
import { NotificationType, PushDeliveryStatus } from '@finnit/database';
import type { ExpoPushMessage } from 'expo-server-sdk';
import { PrismaService } from '../../services/prisma.service';
import { PushDispatcherService } from './push-dispatcher.service';
import { PushSenderService } from './push-sender.service';

const DAYTIME = new Date('2026-12-03T18:00:00Z'); // 12:00 in Mexico City
const NIGHT = new Date('2026-12-04T05:00:00Z'); // 23:00 in Mexico City

const prefs = (extra: Record<string, unknown> = {}) => ({
  pushCards: true,
  pushPayments: true,
  pushBanks: true,
  pushMovements: true,
  pushSupport: true,
  pushDevices: [{ token: 'ExponentPushToken[a]' }],
  ...extra,
});

const notification = (
  id: string,
  type: NotificationType,
  user: Record<string, unknown> = prefs(),
) => ({
  id,
  type,
  title: `Title ${id}`,
  message: `Body ${id}`,
  relatedEntityId: 'e1',
  relatedEntityType: 'thing',
  user,
});

describe('PushDispatcherService', () => {
  let prisma: DeepMockProxy<PrismaService>;
  let expo: {
    chunkPushNotifications: jest.Mock;
    sendPushNotificationsAsync: jest.Mock;
    chunkPushNotificationReceiptIds: jest.Mock;
    getPushNotificationReceiptsAsync: jest.Mock;
    isExpoPushToken: jest.Mock;
  };
  let service: PushDispatcherService;

  beforeEach(() => {
    prisma = mockDeep<PrismaService>();
    expo = {
      chunkPushNotifications: jest.fn((m: ExpoPushMessage[]) => [m]),
      sendPushNotificationsAsync: jest.fn(),
      chunkPushNotificationReceiptIds: jest.fn((ids: string[]) => [ids]),
      getPushNotificationReceiptsAsync: jest.fn(),
      isExpoPushToken: jest.fn(),
    };
    service = new PushDispatcherService(
      prisma,
      expo,
      new PushSenderService(prisma, expo),
    );
  });

  describe('dispatch', () => {
    it('holds everything during quiet hours, recording nothing', async () => {
      await expect(service.dispatch(NIGHT)).resolves.toEqual({
        quiet: true,
        sent: 0,
        skipped: 0,
        failed: 0,
      });
      expect(prisma.$queryRaw).not.toHaveBeenCalled();
      expect(prisma.pushDelivery.create).not.toHaveBeenCalled();
      expect(prisma.pushDelivery.createMany).not.toHaveBeenCalled();
    });

    it('ignores users with a pending account deletion', async () => {
      prisma.$queryRaw.mockResolvedValue([{ id: 'n1' }] as never);
      prisma.notification.findMany.mockResolvedValue([] as never);

      await service.dispatch(DAYTIME);

      const [sql] = prisma.$queryRaw.mock.calls[0] as unknown as [
        { strings: string[]; values: unknown[] },
      ];
      expect(sql.strings.join('?')).toContain(
        'u."deletionRequestedAt" IS NULL',
      );
      expect(sql.values).toContain(500);
      expect(sql.values).toContainEqual(new Date('2026-12-02T18:00:00Z'));
      expect(prisma.notification.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: { in: ['n1'] }, user: { deletionRequestedAt: null } },
        }),
      );
      expect(expo.sendPushNotificationsAsync).not.toHaveBeenCalled();
    });

    it('honors the support switch for support requests', async () => {
      prisma.$queryRaw.mockResolvedValue([{ id: 'n1' }] as never);
      prisma.notification.findMany.mockResolvedValue([
        notification(
          'n1',
          NotificationType.support_request,
          prefs({ pushSupport: false }),
        ),
      ] as never);

      const result = await service.dispatch(DAYTIME);

      expect(result).toEqual({ quiet: false, sent: 0, skipped: 1, failed: 0 });
      expect(expo.sendPushNotificationsAsync).not.toHaveBeenCalled();
    });

    it('skips groups turned off and users without phones; sends the rest', async () => {
      prisma.$queryRaw.mockResolvedValue([
        { id: 'n1' },
        { id: 'n2' },
        { id: 'n3' },
      ] as never);
      prisma.notification.findMany.mockResolvedValue([
        notification(
          'n1',
          NotificationType.card_due,
          prefs({ pushCards: false }),
        ),
        notification(
          'n2',
          NotificationType.bank_sync,
          prefs({ pushDevices: [] }),
        ),
        notification(
          'n3',
          NotificationType.recurring,
          prefs({
            pushDevices: [
              { token: 'ExponentPushToken[a]' },
              { token: 'ExponentPushToken[b]' },
            ],
          }),
        ),
      ] as never);
      expo.sendPushNotificationsAsync.mockResolvedValue([
        { status: 'ok', id: 't1' },
        { status: 'ok', id: 't2' },
      ]);

      const result = await service.dispatch(DAYTIME);

      expect(result).toEqual({ quiet: false, sent: 1, skipped: 2, failed: 0 });
      expect(prisma.pushDelivery.createMany).toHaveBeenCalledWith({
        data: [
          {
            notificationId: 'n1',
            status: PushDeliveryStatus.skipped,
            ticketIds: [],
          },
          {
            notificationId: 'n2',
            status: PushDeliveryStatus.skipped,
            ticketIds: [],
          },
        ],
        skipDuplicates: true,
      });
      expect(expo.sendPushNotificationsAsync).toHaveBeenCalledWith([
        {
          to: 'ExponentPushToken[a]',
          title: 'Title n3',
          body: 'Body n3',
          sound: 'default',
          data: {
            notificationId: 'n3',
            type: NotificationType.recurring,
            relatedEntityId: 'e1',
            relatedEntityType: 'thing',
          },
        },
        expect.objectContaining({ to: 'ExponentPushToken[b]' }),
      ]);
      expect(prisma.pushDelivery.create).toHaveBeenCalledWith({
        data: {
          notificationId: 'n3',
          status: PushDeliveryStatus.sent,
          ticketIds: ['t1', 't2'],
        },
      });
      expect(prisma.pushDevice.deleteMany).not.toHaveBeenCalled();
    });

    it('forgets phones Expo says are not registered', async () => {
      prisma.$queryRaw.mockResolvedValue([{ id: 'n1' }, { id: 'n2' }] as never);
      prisma.notification.findMany.mockResolvedValue([
        notification(
          'n1',
          NotificationType.uncategorized,
          prefs({
            pushDevices: [
              { token: 'ExponentPushToken[a]' },
              { token: 'ExponentPushToken[gone]' },
            ],
          }),
        ),
        notification(
          'n2',
          NotificationType.summary,
          prefs({ pushDevices: [{ token: 'ExponentPushToken[gone2]' }] }),
        ),
      ] as never);
      expo.sendPushNotificationsAsync.mockResolvedValue([
        { status: 'ok', id: 't1' },
        {
          status: 'error',
          message: 'gone',
          details: {
            error: 'DeviceNotRegistered',
            expoPushToken: 'ExponentPushToken[gone]',
          },
        },
        {
          status: 'error',
          message: 'gone',
          details: { error: 'DeviceNotRegistered' },
        },
      ]);

      const result = await service.dispatch(DAYTIME);

      expect(result).toEqual({ quiet: false, sent: 1, skipped: 0, failed: 1 });
      expect(prisma.pushDelivery.create).toHaveBeenCalledWith({
        data: {
          notificationId: 'n1',
          status: PushDeliveryStatus.sent,
          ticketIds: ['t1'],
        },
      });
      expect(prisma.pushDelivery.create).toHaveBeenCalledWith({
        data: {
          notificationId: 'n2',
          status: PushDeliveryStatus.failed,
          ticketIds: [],
        },
      });
      expect(prisma.pushDevice.deleteMany).toHaveBeenCalledWith({
        where: {
          token: {
            in: ['ExponentPushToken[gone]', 'ExponentPushToken[gone2]'],
          },
        },
      });
    });

    it('records failed when Expo refuses the request', async () => {
      prisma.$queryRaw.mockResolvedValue([{ id: 'n1' }] as never);
      prisma.notification.findMany.mockResolvedValue([
        notification('n1', NotificationType.budget),
      ] as never);
      expo.sendPushNotificationsAsync.mockRejectedValue(new Error('503'));

      const result = await service.dispatch(DAYTIME);

      expect(result.failed).toBe(1);
      expect(prisma.pushDelivery.create).toHaveBeenCalledWith({
        data: {
          notificationId: 'n1',
          status: PushDeliveryStatus.failed,
          ticketIds: [],
        },
      });
    });

    it('does nothing when every notification was handled', async () => {
      prisma.$queryRaw.mockResolvedValue([] as never);
      await expect(service.dispatch(DAYTIME)).resolves.toEqual({
        quiet: false,
        sent: 0,
        skipped: 0,
        failed: 0,
      });
      expect(prisma.notification.findMany).not.toHaveBeenCalled();
    });
  });

  it('dispatchJob never overlaps itself', async () => {
    let release: () => void = () => undefined;
    const dispatch = jest.spyOn(service, 'dispatch').mockImplementation(
      () =>
        new Promise((resolve) => {
          release = () =>
            resolve({ quiet: false, sent: 0, skipped: 0, failed: 0 });
        }),
    );
    const first = service.dispatchJob();
    await service.dispatchJob();
    expect(dispatch).toHaveBeenCalledTimes(1);
    release();
    await first;
    dispatch.mockResolvedValue({ quiet: true, sent: 0, skipped: 0, failed: 0 });
    await service.dispatchJob();
    expect(dispatch).toHaveBeenCalledTimes(2);
  });

  describe('checkReceipts', () => {
    it('reads receipts of deliveries sent 15+ minutes ago and forgets unregistered phones', async () => {
      prisma.pushDelivery.findMany.mockResolvedValue([
        { id: 'd1', ticketIds: ['t1', 't2'] },
        { id: 'd2', ticketIds: ['t3'] },
      ] as never);
      expo.getPushNotificationReceiptsAsync.mockResolvedValue({
        t1: { status: 'ok' },
        t2: {
          status: 'error',
          message: 'gone',
          details: {
            error: 'DeviceNotRegistered',
            expoPushToken: 'ExponentPushToken[gone]',
          },
        },
        t3: {
          status: 'error',
          message: 'too big',
          details: { error: 'MessageTooBig' },
        },
      });
      prisma.pushDevice.deleteMany.mockResolvedValue({ count: 1 });

      await expect(service.checkReceipts(DAYTIME)).resolves.toEqual({
        checked: 2,
        errors: 2,
        removedDevices: 1,
      });
      expect(prisma.pushDelivery.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: {
            status: PushDeliveryStatus.sent,
            receiptsCheckedAt: null,
            createdAt: { lte: new Date('2026-12-03T17:45:00Z') },
          },
        }),
      );
      expect(expo.getPushNotificationReceiptsAsync).toHaveBeenCalledWith([
        't1',
        't2',
        't3',
      ]);
      expect(prisma.pushDevice.deleteMany).toHaveBeenCalledWith({
        where: { token: { in: ['ExponentPushToken[gone]'] } },
      });
      expect(prisma.pushDelivery.updateMany).toHaveBeenCalledWith({
        where: { id: { in: ['d1', 'd2'] } },
        data: { receiptsCheckedAt: DAYTIME },
      });
    });

    it('does nothing without deliveries to check', async () => {
      prisma.pushDelivery.findMany.mockResolvedValue([] as never);
      await expect(service.checkReceipts(DAYTIME)).resolves.toEqual({
        checked: 0,
        errors: 0,
        removedDevices: 0,
      });
      expect(expo.getPushNotificationReceiptsAsync).not.toHaveBeenCalled();
    });
  });
});
