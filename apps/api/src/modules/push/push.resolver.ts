import { UseGuards } from '@nestjs/common';
import { Args, ID, Mutation, Query, Resolver } from '@nestjs/graphql';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import type { UserRecord } from '../../common/types/models/user.model';
import { PushDeviceInfo } from '../../common/types/models/push-device.model';
import { CurrentSessionId } from '../sessions/current-session.decorator';
import {
  PushPreferences,
  RegisterPushDeviceInput,
  TestPushResult,
  UpdatePushPreferencesInput,
} from './dto/push.dto';
import { PushService } from './push.service';

@Resolver()
@UseGuards(JwtAuthGuard)
export class PushResolver {
  constructor(private readonly push: PushService) {}

  @Mutation(() => Boolean, {
    description:
      "Keeps this phone's Expo push token for the signed-in user (a token of another user moves to this one)",
  })
  registerPushDevice(
    @CurrentUser() user: UserRecord,
    @Args('input') input: RegisterPushDeviceInput,
    @CurrentSessionId() sessionId: string | undefined,
  ): Promise<boolean> {
    return this.push.registerDevice(user.id, input, sessionId);
  }

  @Query(() => [PushDeviceInfo], {
    description:
      "The signed-in user's phones that receive push, most recently seen first",
  })
  myPushDevices(@CurrentUser() user: UserRecord): Promise<PushDeviceInfo[]> {
    return this.push.devices(user.id);
  }

  @Mutation(() => [TestPushResult], {
    description:
      "Sends a test push now (quiet hours and group switches don't apply) to one of the user's phones, or to all of them without deviceId. Empty when the user has no phones.",
  })
  sendTestPush(
    @CurrentUser() user: UserRecord,
    @Args('deviceId', { type: () => ID, nullable: true })
    deviceId?: string,
    @Args('title', { type: () => String, nullable: true }) title?: string,
    @Args('body', { type: () => String, nullable: true }) body?: string,
  ): Promise<TestPushResult[]> {
    return this.push.sendTest(user.id, { deviceId, title, body });
  }

  @Mutation(() => Boolean, {
    description: "Forgets one of the signed-in user's phones (signing out)",
  })
  unregisterPushDevice(
    @CurrentUser() user: UserRecord,
    @Args('token') token: string,
  ): Promise<boolean> {
    return this.push.unregisterDevice(user.id, token);
  }

  @Query(() => PushPreferences, {
    description: 'Which groups of notifications reach the phone as push',
  })
  pushPreferences(@CurrentUser() user: UserRecord): Promise<PushPreferences> {
    return this.push.preferences(user.id);
  }

  @Mutation(() => PushPreferences, {
    description: 'Turns push groups on or off (only the ones given)',
  })
  updatePushPreferences(
    @CurrentUser() user: UserRecord,
    @Args('input') input: UpdatePushPreferencesInput,
  ): Promise<PushPreferences> {
    return this.push.updatePreferences(user.id, input);
  }
}
