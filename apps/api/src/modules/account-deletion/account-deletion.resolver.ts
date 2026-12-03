import { UseGuards } from '@nestjs/common';
import { Field, Int, Mutation, ObjectType, Resolver } from '@nestjs/graphql';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import type { UserRecord } from '../../common/types/models/user.model';
import {
  ACCOUNT_DELETION_GRACE_DAYS,
  AccountDeletionService,
} from './account-deletion.service';

@ObjectType()
export class AccountDeletion {
  @Field({ description: 'When the account and its data are erased' })
  deleteAfter: Date;

  @Field(() => Int, {
    description: 'Days the user has to cancel by signing in again',
  })
  graceDays: number;
}

@Resolver()
export class AccountDeletionResolver {
  constructor(private readonly service: AccountDeletionService) {}

  @UseGuards(JwtAuthGuard)
  @Mutation(() => AccountDeletion, {
    description:
      "Deletes the signed-in user's account: every session ends now and everything is erased after the grace days; signing in before then cancels it",
  })
  async requestAccountDeletion(
    @CurrentUser() user: UserRecord,
  ): Promise<AccountDeletion> {
    const deleteAfter = await this.service.request(user.id);
    return { deleteAfter, graceDays: ACCOUNT_DELETION_GRACE_DAYS };
  }
}
