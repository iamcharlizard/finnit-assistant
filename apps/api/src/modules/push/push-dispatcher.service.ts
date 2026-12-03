import { Inject, Injectable, Logger } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { Prisma, PushDeliveryStatus } from '@finnit/database';
import type { ExpoPushMessage, ExpoPushTicket } from 'expo-server-sdk';
import { PrismaService } from '../../services/prisma.service';
import { PUSH_CLIENT, type PushClient } from './push-client';
import { isQuietHour, PUSH_GROUP_FIELD, pushGroupOf } from './push-rules';

/** Notifications older than this are never pushed. */
export const PUSH_WINDOW_HOURS = 24;
/** Most notifications one dispatch run sends. */
export const PUSH_BATCH_SIZE = 500;
/** Expo's receipts are read this long after sending. */
export const RECEIPT_DELAY_MINUTES = 15;
/** Most deliveries one receipts run checks. */
export const RECEIPT_BATCH_SIZE = 1000;

const DEVICE_NOT_REGISTERED = 'DeviceNotRegistered';

export interface DispatchResult {
  quiet: boolean;
  sent: number;
  skipped: number;
  failed: number;
}

interface Outgoing {
  notificationId: string;
  token: string;
  message: ExpoPushMessage;
}

/**
 * Sends the in-app notifications to the users' phones through Expo's push
 * service. A PushDelivery row records each notification's outcome (the
 * Notification table is synced to devices, so it is never touched here).
 */
@Injectable()
export class PushDispatcherService {
  private readonly logger = new Logger(PushDispatcherService.name);
  // One API replica per environment: an in-memory flag keeps runs apart.
  private dispatching = false;
  private checkingReceipts = false;

  constructor(
    private readonly prisma: PrismaService,
    @Inject(PUSH_CLIENT) private readonly expo: PushClient,
  ) {}

  @Cron('* * * * *', {
    name: 'push-dispatch',
    timeZone: 'America/Mexico_City',
  })
  async dispatchJob(): Promise<void> {
    if (this.dispatching) return;
    this.dispatching = true;
    try {
      const result = await this.dispatch(new Date());
      if (result.sent || result.failed) {
        this.logger.log(
          `Push: ${result.sent} sent, ${result.skipped} skipped, ${result.failed} failed`,
        );
      }
    } catch (error) {
      this.logger.error('Push dispatch failed', error as Error);
    } finally {
      this.dispatching = false;
    }
  }

  @Cron('*/15 * * * *', {
    name: 'push-receipts',
    timeZone: 'America/Mexico_City',
  })
  async receiptsJob(): Promise<void> {
    if (this.checkingReceipts) return;
    this.checkingReceipts = true;
    try {
      const result = await this.checkReceipts(new Date());
      if (result.removedDevices || result.errors) {
        this.logger.log(
          `Push receipts: ${result.checked} deliveries checked, ${result.errors} errors, ${result.removedDevices} devices removed`,
        );
      }
    } catch (error) {
      this.logger.error('Push receipts check failed', error as Error);
    } finally {
      this.checkingReceipts = false;
    }
  }

  /** Pushes the notifications not handled yet (none during quiet hours). */
  async dispatch(now: Date): Promise<DispatchResult> {
    const result: DispatchResult = {
      quiet: false,
      sent: 0,
      skipped: 0,
      failed: 0,
    };
    if (isQuietHour(now)) return { ...result, quiet: true };

    const since = new Date(now.getTime() - PUSH_WINDOW_HOURS * 3_600_000);
    const pending = await this.prisma.$queryRaw<{ id: string }[]>(Prisma.sql`
      SELECT n."id"
      FROM "Notification" n
      JOIN "User" u ON u."id" = n."userId"
      WHERE n."createdAt" >= ${since}
        AND u."deletionRequestedAt" IS NULL
        AND NOT EXISTS (SELECT 1 FROM "PushDelivery" d WHERE d."notificationId" = n."id")
      ORDER BY n."createdAt" ASC
      LIMIT ${PUSH_BATCH_SIZE}`);
    if (pending.length === 0) return result;

    const notifications = await this.prisma.notification.findMany({
      where: {
        id: { in: pending.map((p) => p.id) },
        user: { deletionRequestedAt: null },
      },
      orderBy: { createdAt: 'asc' },
      select: {
        id: true,
        type: true,
        title: true,
        message: true,
        relatedEntityId: true,
        relatedEntityType: true,
        user: {
          select: {
            pushCards: true,
            pushPayments: true,
            pushBanks: true,
            pushMovements: true,
            pushSupport: true,
            pushDevices: { select: { token: true } },
          },
        },
      },
    });

    const skipped: string[] = [];
    const outgoing: Outgoing[] = [];
    for (const n of notifications) {
      const enabled = n.user[PUSH_GROUP_FIELD[pushGroupOf(n.type)]];
      if (!enabled || n.user.pushDevices.length === 0) {
        skipped.push(n.id);
        continue;
      }
      for (const { token } of n.user.pushDevices) {
        outgoing.push({
          notificationId: n.id,
          token,
          message: {
            to: token,
            title: n.title,
            body: n.message,
            sound: 'default',
            data: {
              notificationId: n.id,
              type: n.type,
              relatedEntityId: n.relatedEntityId,
              relatedEntityType: n.relatedEntityType,
            },
          },
        });
      }
    }

    if (skipped.length > 0) {
      await this.prisma.pushDelivery.createMany({
        data: skipped.map((notificationId) => ({
          notificationId,
          status: PushDeliveryStatus.skipped,
          ticketIds: [],
        })),
        skipDuplicates: true,
      });
      result.skipped = skipped.length;
    }
    if (outgoing.length === 0) return result;

    const tickets = await this.send(outgoing);

    // One delivery per notification: its devices' ticket ids.
    const byNotification = new Map<
      string,
      { ticketIds: string[]; errors: string[] }
    >();
    const unregistered = new Set<string>();
    outgoing.forEach((out, i) => {
      const entry = byNotification.get(out.notificationId) ?? {
        ticketIds: [],
        errors: [],
      };
      byNotification.set(out.notificationId, entry);
      const ticket = tickets[i];
      if (ticket.status === 'ok') {
        entry.ticketIds.push(ticket.id);
        return;
      }
      entry.errors.push(ticket.details?.error ?? ticket.message);
      if (ticket.details?.error === DEVICE_NOT_REGISTERED) {
        unregistered.add(ticket.details.expoPushToken ?? out.token);
      }
    });

    for (const [notificationId, entry] of byNotification) {
      const failed = entry.ticketIds.length === 0;
      if (failed) {
        this.logger.warn(
          `Push for notification ${notificationId} failed: ${entry.errors.join(', ')}`,
        );
      }
      await this.prisma.pushDelivery.create({
        data: {
          notificationId,
          status: failed ? PushDeliveryStatus.failed : PushDeliveryStatus.sent,
          ticketIds: entry.ticketIds,
        },
      });
      if (failed) result.failed++;
      else result.sent++;
    }

    if (unregistered.size > 0) {
      await this.prisma.pushDevice.deleteMany({
        where: { token: { in: [...unregistered] } },
      });
    }
    return result;
  }

  /** Sends in Expo's chunks; a chunk Expo refuses counts as an error ticket per message. */
  private async send(outgoing: Outgoing[]): Promise<ExpoPushTicket[]> {
    const tickets: ExpoPushTicket[] = [];
    // One recipient per message, so chunks keep the messages' order 1:1.
    for (const chunk of this.expo.chunkPushNotifications(
      outgoing.map((o) => o.message),
    )) {
      try {
        const sent = await this.expo.sendPushNotificationsAsync(chunk);
        tickets.push(...sent);
      } catch (error) {
        const message = (error as Error).message ?? 'Expo request failed';
        this.logger.error('Expo push request failed', error as Error);
        tickets.push(
          ...chunk.map((): ExpoPushTicket => ({ status: 'error', message })),
        );
      }
    }
    return tickets;
  }

  /**
   * Reads Expo's receipts for what went out at least 15 minutes ago: phones
   * that uninstalled the app (DeviceNotRegistered) are forgotten.
   */
  async checkReceipts(
    now: Date,
  ): Promise<{ checked: number; errors: number; removedDevices: number }> {
    const before = new Date(now.getTime() - RECEIPT_DELAY_MINUTES * 60_000);
    const deliveries = await this.prisma.pushDelivery.findMany({
      where: {
        status: PushDeliveryStatus.sent,
        receiptsCheckedAt: null,
        createdAt: { lte: before },
      },
      orderBy: { createdAt: 'asc' },
      take: RECEIPT_BATCH_SIZE,
      select: { id: true, ticketIds: true },
    });
    if (deliveries.length === 0) {
      return { checked: 0, errors: 0, removedDevices: 0 };
    }

    const ids = deliveries.flatMap((d) => d.ticketIds);
    const unregistered = new Set<string>();
    let errors = 0;
    for (const chunk of this.expo.chunkPushNotificationReceiptIds(ids)) {
      const receipts = await this.expo.getPushNotificationReceiptsAsync(chunk);
      for (const [id, receipt] of Object.entries(receipts)) {
        if (receipt.status !== 'error') continue;
        errors++;
        if (
          receipt.details?.error === DEVICE_NOT_REGISTERED &&
          receipt.details.expoPushToken
        ) {
          unregistered.add(receipt.details.expoPushToken);
        } else {
          this.logger.warn(
            `Push receipt ${id}: ${receipt.details?.error ?? ''} ${receipt.message}`,
          );
        }
      }
    }

    let removedDevices = 0;
    if (unregistered.size > 0) {
      ({ count: removedDevices } = await this.prisma.pushDevice.deleteMany({
        where: { token: { in: [...unregistered] } },
      }));
    }
    await this.prisma.pushDelivery.updateMany({
      where: { id: { in: deliveries.map((d) => d.id) } },
      data: { receiptsCheckedAt: now },
    });
    return { checked: deliveries.length, errors, removedDevices };
  }
}
