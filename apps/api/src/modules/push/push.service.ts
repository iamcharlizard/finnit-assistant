import { Inject, Injectable, Logger } from '@nestjs/common';
import type { ExpoPushMessage } from 'expo-server-sdk';
import { PrismaService } from '../../services/prisma.service';
import {
  NotFoundError,
  ValidationError,
} from '../../common/exceptions/graphql-error.exception';
import {
  PUSH_PLATFORMS,
  TEST_PUSH_BODY_MAX,
  TEST_PUSH_TITLE_MAX,
  type PushPreferences,
  type RegisterPushDeviceInput,
  type TestPushResult,
  type UpdatePushPreferencesInput,
} from './dto/push.dto';
import {
  type PushDeviceInfo,
  toPushDeviceInfo,
} from '../../common/types/models/push-device.model';
import { PUSH_CLIENT, type PushClient } from './push-client';
import { PUSH_GROUP_FIELD, PUSH_GROUPS } from './push-rules';
import { PushSenderService } from './push-sender.service';

/** What a test push says when the caller gives no text (the app is in es-MX). */
export const TEST_PUSH_DEFAULT_TITLE = 'Notificación de prueba';
export const TEST_PUSH_DEFAULT_BODY =
  'Si ves esto, las notificaciones llegan a este teléfono.';

export interface TestPushOptions {
  /** One of the user's phones; all of them when absent. */
  deviceId?: string | null;
  title?: string | null;
  body?: string | null;
}

/** Trims; empty means "use the default"; too long is refused. */
function testText(
  value: string | null | undefined,
  fallback: string,
  max: number,
  field: string,
): string {
  const text = value?.trim();
  if (!text) return fallback;
  if (text.length > max) {
    throw new ValidationError(`${field} must be at most ${max} characters`);
  }
  return text;
}

/** Optional device detail: trimmed, cut to the column's size, empty → null. */
function detail(value: string | null | undefined, max: number) {
  const text = value?.trim();
  return text ? text.slice(0, max) : null;
}

const PREFERENCE_SELECT = {
  pushCards: true,
  pushPayments: true,
  pushBanks: true,
  pushMovements: true,
  pushSupport: true,
} as const;

type PreferenceRow = Record<
  (typeof PUSH_GROUP_FIELD)[keyof typeof PUSH_GROUP_FIELD],
  boolean
>;

function toPreferences(row: PreferenceRow): PushPreferences {
  return {
    cards: row.pushCards,
    payments: row.pushPayments,
    banks: row.pushBanks,
    movements: row.pushMovements,
    support: row.pushSupport,
  };
}

/** The user's phones that receive push, and which groups they want. */
@Injectable()
export class PushService {
  private readonly logger = new Logger(PushService.name);

  constructor(
    private readonly prisma: PrismaService,
    @Inject(PUSH_CLIENT) private readonly expo: PushClient,
    private readonly sender: PushSenderService,
  ) {}

  /**
   * Keeps a phone's token for the signed-in user, with what the phone says
   * about itself and the session that registered it (ending that session
   * forgets the phone). A token another user registered (the phone changed
   * hands or accounts) moves to this one.
   */
  async registerDevice(
    userId: string,
    input: RegisterPushDeviceInput,
    sessionId?: string | null,
    now = new Date(),
  ): Promise<boolean> {
    const token = input.token.trim();
    if (!this.expo.isExpoPushToken(token)) {
      throw new ValidationError('Invalid push token');
    }
    if (!(PUSH_PLATFORMS as readonly string[]).includes(input.platform)) {
      throw new ValidationError("Platform must be 'ios' or 'android'");
    }
    const data = {
      userId,
      platform: input.platform,
      deviceName: detail(input.deviceName, 100),
      model: detail(input.model, 100),
      osVersion: detail(input.osVersion, 40),
      appVersion: detail(input.appVersion, 40),
      sessionId: sessionId ?? null,
      lastSeenAt: now,
    };
    await this.prisma.pushDevice.upsert({
      where: { token },
      create: { ...data, token },
      update: data,
    });
    return true;
  }

  /** The user's phones that receive push, most recently seen first. */
  async devices(userId: string): Promise<PushDeviceInfo[]> {
    const rows = await this.prisma.pushDevice.findMany({
      where: { userId },
      orderBy: { lastSeenAt: 'desc' },
    });
    return rows.map(toPushDeviceInfo);
  }

  /**
   * Sends a test push to one of the user's phones or to all of them, right
   * away: quiet hours and the group switches don't apply. It's logged, not
   * recorded as a PushDelivery (those belong to notifications).
   */
  async sendTest(
    userId: string,
    options: TestPushOptions = {},
  ): Promise<TestPushResult[]> {
    const title = testText(
      options.title,
      TEST_PUSH_DEFAULT_TITLE,
      TEST_PUSH_TITLE_MAX,
      'Title',
    );
    const body = testText(
      options.body,
      TEST_PUSH_DEFAULT_BODY,
      TEST_PUSH_BODY_MAX,
      'Body',
    );
    const devices = await this.prisma.pushDevice.findMany({
      where: { userId, ...(options.deviceId && { id: options.deviceId }) },
      orderBy: { lastSeenAt: 'desc' },
      select: { id: true, token: true },
    });
    if (options.deviceId && devices.length === 0) {
      throw new NotFoundError('Push device not found');
    }
    if (devices.length === 0) return [];

    const messages: ExpoPushMessage[] = devices.map((d) => ({
      to: d.token,
      title,
      body,
      sound: 'default',
      data: { type: 'test' },
    }));
    const tickets = await this.sender.send(messages);
    const results = devices.map((device, i): TestPushResult => {
      const ticket = tickets[i];
      return ticket?.status === 'ok'
        ? { deviceId: device.id, status: 'ok', ticketId: ticket.id }
        : {
            deviceId: device.id,
            status: 'error',
            error:
              ticket?.details?.error ??
              ticket?.message ??
              'No ticket from Expo',
          };
    });
    const failed = results.filter((r) => r.status === 'error');
    this.logger.log(
      `Test push for user ${userId}: ${results.length - failed.length} sent, ${failed.length} failed${
        failed.length ? ` (${failed.map((f) => f.error).join(', ')})` : ''
      }`,
    );
    return results;
  }

  /** Forgets a phone of the signed-in user (signing out); true either way. */
  async unregisterDevice(userId: string, token: string): Promise<boolean> {
    await this.prisma.pushDevice.deleteMany({
      where: { token: token.trim(), userId },
    });
    return true;
  }

  async preferences(userId: string): Promise<PushPreferences> {
    const row = await this.prisma.user.findUnique({
      where: { id: userId },
      select: PREFERENCE_SELECT,
    });
    if (!row) throw new NotFoundError('User not found');
    return toPreferences(row);
  }

  /** Changes only the groups given. */
  async updatePreferences(
    userId: string,
    input: UpdatePushPreferencesInput,
  ): Promise<PushPreferences> {
    const data: Partial<PreferenceRow> = {};
    for (const group of PUSH_GROUPS) {
      const value = input[group];
      if (typeof value === 'boolean') data[PUSH_GROUP_FIELD[group]] = value;
    }
    const row = await this.prisma.user.update({
      where: { id: userId },
      data,
      select: PREFERENCE_SELECT,
    });
    return toPreferences(row);
  }
}
