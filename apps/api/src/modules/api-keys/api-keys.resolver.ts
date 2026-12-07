import { UseGuards } from '@nestjs/common';
import { Args, ID, Mutation, Query, Resolver } from '@nestjs/graphql';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import type { UserRecord } from '../../common/types/models/user.model';
import {
  ApiKeyInfo,
  CreateApiKeyInput,
  CreatedApiKey,
} from './dto/api-key.dto';
import { ApiKeysService } from './api-keys.service';

/** Managed from the web with the user's session, never with an API key. */
@Resolver()
@UseGuards(JwtAuthGuard)
export class ApiKeysResolver {
  constructor(private readonly keys: ApiKeysService) {}

  @Query(() => [ApiKeyInfo], {
    description:
      "The signed-in user's API keys (expired ones too, not revoked ones), newest first",
  })
  apiKeys(@CurrentUser() user: UserRecord): Promise<ApiKeyInfo[]> {
    return this.keys.list(user.id);
  }

  @Mutation(() => CreatedApiKey, {
    description:
      'Creates an API key (at most 10 active per user). Its secret is only returned here.',
  })
  createApiKey(
    @CurrentUser() user: UserRecord,
    @Args('input') input: CreateApiKeyInput,
  ): Promise<CreatedApiKey> {
    return this.keys.create(user.id, input);
  }

  @Mutation(() => Boolean, {
    description: 'Revokes one of the user’s API keys: it stops working at once',
  })
  revokeApiKey(
    @CurrentUser() user: UserRecord,
    @Args('id', { type: () => ID }) id: string,
  ): Promise<boolean> {
    return this.keys.revoke(user.id, id);
  }
}
