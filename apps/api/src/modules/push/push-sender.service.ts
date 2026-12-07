import { Inject, Injectable, Logger } from '@nestjs/common';
import type { ExpoPushMessage, ExpoPushTicket } from 'expo-server-sdk';
import { PrismaService } from '../../services/prisma.service';
import { PUSH_CLIENT, type PushClient } from './push-client';

export const DEVICE_NOT_REGISTERED = 'DeviceNotRegistered';

/**
 * Sends push messages through Expo's push service. Phones Expo says no
 * longer have the app (DeviceNotRegistered) are forgotten right away.
 */
@Injectable()
export class PushSenderService {
  private readonly logger = new Logger(PushSenderService.name);

  constructor(
    private readonly prisma: PrismaService,
    @Inject(PUSH_CLIENT) private readonly expo: PushClient,
  ) {}

  /**
   * Sends in Expo's chunks and returns one ticket per message, in the same
   * order. Each message must have a single recipient (`to` a string). A chunk
   * Expo refuses counts as an error ticket per message.
   */
  async send(messages: ExpoPushMessage[]): Promise<ExpoPushTicket[]> {
    const tickets: ExpoPushTicket[] = [];
    // One recipient per message, so chunks keep the messages' order 1:1.
    for (const chunk of this.expo.chunkPushNotifications(messages)) {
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

    const unregistered = new Set<string>();
    tickets.forEach((ticket, i) => {
      if (ticket.status !== 'error') return;
      if (ticket.details?.error !== DEVICE_NOT_REGISTERED) return;
      const to = messages[i]?.to;
      const token =
        ticket.details.expoPushToken ?? (typeof to === 'string' ? to : null);
      if (token) unregistered.add(token);
    });
    if (unregistered.size > 0) {
      await this.prisma.pushDevice.deleteMany({
        where: { token: { in: [...unregistered] } },
      });
    }
    return tickets;
  }
}
