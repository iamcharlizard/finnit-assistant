import { Args, ID, Mutation, Query, Resolver } from '@nestjs/graphql';
import { UseGuards } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { AdminGuard } from '../../common/guards/admin.guard';
import { GqlThrottlerGuard } from '../../common/throttling/gql-throttler.guard';
import { limits } from '../../common/throttling/throttling';
import { SupportService } from './support.service';
import {
  CreateSupportRequestInput,
  CreateSupportRequestResult,
  SupportRequest,
  SupportRequestConnection,
  SupportRequestsArgs,
  UpdateSupportRequestInput,
} from './dto/support.dto';

/** The public support form (/support) and its admin panel. */
@Resolver(() => SupportRequest)
export class SupportResolver {
  constructor(private readonly support: SupportService) {}

  @UseGuards(GqlThrottlerGuard)
  @Throttle(limits(5, 3))
  @Mutation(() => CreateSupportRequestResult, {
    description:
      'Public (no sign-in): sends a message to Finnit support. Rate-limited per IP and per email.',
  })
  async createSupportRequest(
    @Args('input') input: CreateSupportRequestInput,
  ): Promise<CreateSupportRequestResult> {
    return this.support.create(input);
  }

  @UseGuards(JwtAuthGuard, AdminGuard)
  @Query(() => SupportRequestConnection, {
    description: 'Admin only. Newest first.',
  })
  async supportRequests(
    @Args() args: SupportRequestsArgs,
  ): Promise<SupportRequestConnection> {
    return this.support.list(args);
  }

  @UseGuards(JwtAuthGuard, AdminGuard)
  @Mutation(() => SupportRequest, { description: 'Admin only' })
  async updateSupportRequest(
    @Args('id', { type: () => ID }) id: string,
    @Args('input') input: UpdateSupportRequestInput,
  ): Promise<SupportRequest> {
    return this.support.update(id, input);
  }
}
