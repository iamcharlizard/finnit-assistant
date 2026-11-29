import { UseGuards } from '@nestjs/common';
import { Args, ID, Int, Mutation, Query, Resolver } from '@nestjs/graphql';

import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { User } from '../../common/types/models/user.model';
import {
  SyncOpResultType,
  SyncPage,
  SyncPushInput,
  SyncRow,
} from './dto/sync.dto';
import { SyncChangesService } from './sync-changes.service';
import { SyncPushService } from './sync-push.service';

/** The mobile app's offline copy: pull what changed, push what it changed. */
@Resolver()
@UseGuards(JwtAuthGuard)
export class SyncResolver {
  constructor(
    private readonly changes: SyncChangesService,
    private readonly pushes: SyncPushService,
  ) {}

  @Query(() => SyncPage, {
    description:
      'What changed since the cursor (none: everything the user has), as rows and deletions, page by page',
  })
  syncChanges(
    @CurrentUser() user: User,
    @Args('cursor', { nullable: true }) cursor?: string,
    @Args('limit', { type: () => Int, nullable: true }) limit?: number,
  ): Promise<SyncPage> {
    return this.changes.changes(user.id, cursor ?? null, limit);
  }

  @Query(() => SyncRow, {
    nullable: true,
    description:
      "One of the user's rows as it is now (redacted like syncChanges), null when it's gone: what a client shows after STALE_VERSION",
  })
  syncRow(
    @CurrentUser() user: User,
    @Args('entity') entity: string,
    @Args('id', { type: () => ID }) id: string,
  ): Promise<SyncRow | null> {
    return this.changes.row(user.id, entity, id);
  }

  @Mutation(() => [SyncOpResultType], {
    description:
      'Applies what a device changed offline, in order; each change answers APPLIED, CONFLICT, REJECTED or RETRY',
  })
  syncPush(
    @CurrentUser() user: User,
    @Args('input') input: SyncPushInput,
  ): Promise<SyncOpResultType[]> {
    return this.pushes.push(user.id, input.deviceId, input.ops);
  }
}
