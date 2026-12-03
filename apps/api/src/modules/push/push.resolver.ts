import { UseGuards } from '@nestjs/common';
import { Args, Mutation, Query, Resolver } from '@nestjs/graphql';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import type { UserRecord } from '../../common/types/models/user.model';
import {
  PushPreferences,
  RegisterPushDeviceInput,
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
  ): Promise<boolean> {
    return this.push.registerDevice(user.id, input);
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
