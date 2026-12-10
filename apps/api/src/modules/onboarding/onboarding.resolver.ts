import { Args, Mutation, Query, Resolver } from '@nestjs/graphql';
import { UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { User } from '../../common/types/models/user.model';
import {
  OnboardingGuide,
  OnboardingGuideState,
  OnboardingProgress,
} from './dto/onboarding.dto';
import { OnboardingService } from './onboarding.service';

@Resolver(() => OnboardingProgress)
@UseGuards(JwtAuthGuard)
export class OnboardingResolver {
  constructor(private readonly onboarding: OnboardingService) {}

  @Query(() => OnboardingProgress, {
    description: "The user's onboarding progress (guides, checklist, welcome)",
  })
  async onboardingProgress(
    @CurrentUser() user: User,
  ): Promise<OnboardingProgress> {
    return this.onboarding.progress(user.id);
  }

  @Mutation(() => OnboardingProgress, {
    description:
      'Marks a guide seen or skipped, or forgets both (reset). Idempotent',
  })
  async markOnboardingGuide(
    @CurrentUser() user: User,
    @Args('guide', { type: () => OnboardingGuide }) guide: OnboardingGuide,
    @Args('state', { type: () => OnboardingGuideState })
    state: OnboardingGuideState,
  ): Promise<OnboardingProgress> {
    return this.onboarding.markGuide(user.id, guide, state);
  }

  @Mutation(() => OnboardingProgress, {
    description: 'Hides or shows the onboarding checklist on Inicio',
  })
  async setOnboardingChecklistHidden(
    @CurrentUser() user: User,
    @Args('hidden') hidden: boolean,
  ): Promise<OnboardingProgress> {
    return this.onboarding.setChecklistHidden(user.id, hidden);
  }

  @Mutation(() => OnboardingProgress, {
    description: 'The user saw the welcome slides (keeps the first time)',
  })
  async markOnboardingWelcomeSeen(
    @CurrentUser() user: User,
  ): Promise<OnboardingProgress> {
    return this.onboarding.markWelcomeSeen(user.id);
  }
}
