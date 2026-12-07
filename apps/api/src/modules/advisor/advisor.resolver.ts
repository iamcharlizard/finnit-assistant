import { UseGuards } from '@nestjs/common';
import {
  Args,
  Context,
  ID,
  Int,
  Mutation,
  Query,
  Resolver,
} from '@nestjs/graphql';
import type { User } from '@finnit/database';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { ConsentRequiredError } from '../../common/exceptions/graphql-error.exception';
import { FeatureFlagsService } from '../feature-flags/feature-flags.service';
import {
  FeatureGuard,
  RequireFeature,
  featureClientOf,
} from '../feature-flags/feature.guard';
import { AdvisorActionsService } from './actions/advisor-actions.service';
import { AdvisorConversationsService } from './advisor-conversations.service';
import { AdvisorTurnsService } from './advisor-turns.service';
import {
  AdvisorActionResult,
  AdvisorConversation,
  AdvisorConversationConnection,
  AdvisorMessageConnection,
  AdvisorStatus,
} from './dto/advisor.dto';

/**
 * The advisor's GraphQL side (the chat itself streams over REST, see
 * AdvisorController). Everything is behind the `advisor` feature flag
 * except advisorStatus, which answers `enabled: false` instead.
 */
@Resolver()
export class AdvisorResolver {
  constructor(
    private readonly conversations: AdvisorConversationsService,
    private readonly actions: AdvisorActionsService,
    private readonly turns: AdvisorTurnsService,
    private readonly flags: FeatureFlagsService,
  ) {}

  @Query(() => AdvisorStatus)
  @UseGuards(JwtAuthGuard)
  async advisorStatus(
    @CurrentUser() user: User,
    @Context('req') req: object,
  ): Promise<AdvisorStatus> {
    const enabled = await this.flags.isEnabled(
      'advisor',
      user.id,
      featureClientOf(req),
    );
    return this.conversations.status(user.id, enabled);
  }

  @Mutation(() => AdvisorStatus)
  @UseGuards(JwtAuthGuard, FeatureGuard)
  @RequireFeature('advisor')
  async acceptAdvisorConsent(
    @CurrentUser() user: User,
  ): Promise<AdvisorStatus> {
    await this.conversations.acceptConsent(user.id);
    return this.conversations.status(user.id, true);
  }

  @Query(() => AdvisorConversationConnection)
  @UseGuards(JwtAuthGuard, FeatureGuard)
  @RequireFeature('advisor')
  advisorConversations(
    @CurrentUser() user: User,
    @Args('first', { type: () => Int, nullable: true, defaultValue: 20 })
    first: number,
    @Args('after', { type: () => String, nullable: true }) after?: string,
  ): Promise<AdvisorConversationConnection> {
    return this.conversations.conversations(user.id, first, after);
  }

  @Query(() => AdvisorMessageConnection)
  @UseGuards(JwtAuthGuard, FeatureGuard)
  @RequireFeature('advisor')
  advisorMessages(
    @CurrentUser() user: User,
    @Args('conversationId', { type: () => ID }) conversationId: string,
    @Args('first', { type: () => Int, nullable: true, defaultValue: 100 })
    first: number,
    @Args('after', { type: () => String, nullable: true }) after?: string,
  ): Promise<AdvisorMessageConnection> {
    return this.conversations.messages(user.id, conversationId, first, after);
  }

  @Mutation(() => AdvisorConversation)
  @UseGuards(JwtAuthGuard, FeatureGuard)
  @RequireFeature('advisor')
  renameAdvisorConversation(
    @CurrentUser() user: User,
    @Args('id', { type: () => ID }) id: string,
    @Args('title') title: string,
  ): Promise<AdvisorConversation> {
    return this.conversations.rename(user.id, id, title);
  }

  @Mutation(() => Boolean)
  @UseGuards(JwtAuthGuard, FeatureGuard)
  @RequireFeature('advisor')
  deleteAdvisorConversation(
    @CurrentUser() user: User,
    @Args('id', { type: () => ID }) id: string,
  ): Promise<boolean> {
    return this.conversations.delete(user.id, id, (c) =>
      this.turns.isRunning(c),
    );
  }

  @Mutation(() => Int)
  @UseGuards(JwtAuthGuard, FeatureGuard)
  @RequireFeature('advisor')
  deleteAllAdvisorConversations(@CurrentUser() user: User): Promise<number> {
    return this.conversations.deleteAll(user.id, (c) =>
      this.turns.isRunning(c),
    );
  }

  @Mutation(() => AdvisorActionResult)
  @UseGuards(JwtAuthGuard, FeatureGuard)
  @RequireFeature('advisor')
  async confirmAdvisorAction(
    @CurrentUser() user: User,
    @Args('id', { type: () => ID }) id: string,
  ): Promise<AdvisorActionResult> {
    if (!user.advisorConsentAt) throw new ConsentRequiredError();
    return this.actions.confirm(user.id, id);
  }

  @Mutation(() => AdvisorActionResult)
  @UseGuards(JwtAuthGuard, FeatureGuard)
  @RequireFeature('advisor')
  rejectAdvisorAction(
    @CurrentUser() user: User,
    @Args('id', { type: () => ID }) id: string,
  ): Promise<AdvisorActionResult> {
    return this.actions.reject(user.id, id);
  }
}
