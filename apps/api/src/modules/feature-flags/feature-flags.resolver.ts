import { UseGuards } from '@nestjs/common';
import { Args, Context, ID, Mutation, Query, Resolver } from '@nestjs/graphql';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { AdminGuard } from '../../common/guards/admin.guard';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { FeatureFlag, UpdateFeatureFlagInput } from './dto/feature-flag.dto';
import { FeatureFlagsService } from './feature-flags.service';
import { featureClientOf } from './feature.guard';

interface GqlContext {
  req?: Parameters<typeof featureClientOf>[0];
}

@Resolver(() => FeatureFlag)
export class FeatureFlagsResolver {
  constructor(private readonly flags: FeatureFlagsService) {}

  @Query(() => [String], {
    description:
      'Feature flag keys turned on for the signed-in user on this client (headers x-finnit-client, x-finnit-app-version)',
  })
  @UseGuards(JwtAuthGuard)
  myFeatures(
    @CurrentUser() user: { id: string },
    @Context() context: GqlContext,
  ): Promise<string[]> {
    return this.flags.enabledFor(user.id, featureClientOf(context.req));
  }

  @Query(() => [FeatureFlag], { description: 'Admin only' })
  @UseGuards(JwtAuthGuard, AdminGuard)
  featureFlags(): Promise<FeatureFlag[]> {
    return this.flags.list();
  }

  @Mutation(() => FeatureFlag, {
    description: 'Admin only. Mode, platforms and minimum app version',
  })
  @UseGuards(JwtAuthGuard, AdminGuard)
  updateFeatureFlag(
    @CurrentUser() actor: { id: string },
    @Args('key') key: string,
    @Args('input') input: UpdateFeatureFlagInput,
  ): Promise<FeatureFlag> {
    return this.flags.update(key, input, actor.id);
  }

  @Mutation(() => FeatureFlag, {
    description:
      'Admin only. Replaces the users the flag lists (who gets it in the users mode)',
  })
  @UseGuards(JwtAuthGuard, AdminGuard)
  setFeatureFlagUsers(
    @CurrentUser() actor: { id: string },
    @Args('key') key: string,
    @Args('userIds', { type: () => [ID] }) userIds: string[],
  ): Promise<FeatureFlag> {
    return this.flags.setUsers(key, userIds, actor.id);
  }
}
