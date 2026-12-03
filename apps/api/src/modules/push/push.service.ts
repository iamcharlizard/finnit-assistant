import { Inject, Injectable } from '@nestjs/common';
import { PrismaService } from '../../services/prisma.service';
import {
  NotFoundError,
  ValidationError,
} from '../../common/exceptions/graphql-error.exception';
import {
  PUSH_PLATFORMS,
  type PushPreferences,
  type RegisterPushDeviceInput,
  type UpdatePushPreferencesInput,
} from './dto/push.dto';
import { PUSH_CLIENT, type PushClient } from './push-client';
import { PUSH_GROUP_FIELD, PUSH_GROUPS } from './push-rules';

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
  constructor(
    private readonly prisma: PrismaService,
    @Inject(PUSH_CLIENT) private readonly expo: PushClient,
  ) {}

  /**
   * Keeps a phone's token for the signed-in user. A token another user
   * registered (the phone changed hands or accounts) moves to this one.
   */
  async registerDevice(
    userId: string,
    input: RegisterPushDeviceInput,
    now = new Date(),
  ): Promise<boolean> {
    const token = input.token.trim();
    if (!this.expo.isExpoPushToken(token)) {
      throw new ValidationError('Invalid push token');
    }
    if (!(PUSH_PLATFORMS as readonly string[]).includes(input.platform)) {
      throw new ValidationError("Platform must be 'ios' or 'android'");
    }
    await this.prisma.pushDevice.upsert({
      where: { token },
      create: { userId, token, platform: input.platform, lastSeenAt: now },
      update: { userId, platform: input.platform, lastSeenAt: now },
    });
    return true;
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
