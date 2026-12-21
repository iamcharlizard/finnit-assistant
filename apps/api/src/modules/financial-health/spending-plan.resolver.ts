import { UseGuards } from '@nestjs/common';
import { Args, Mutation, Query, Resolver } from '@nestjs/graphql';
import type { User } from '@finnit/database';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { SavingsGoal, SetSavingsTargetInput } from './dto/savings-goal.dto';
import { SpendingPlanService } from './spending-plan.service';

/** The savings target (Ajustes and the advisor): any signed-in user, no flag. */
@Resolver()
export class SpendingPlanResolver {
  constructor(private readonly plans: SpendingPlanService) {}

  @Query(() => SavingsGoal)
  @UseGuards(JwtAuthGuard)
  savingsGoal(@CurrentUser() user: User): Promise<SavingsGoal> {
    return this.plans.savingsGoal(user.id);
  }

  @Mutation(() => SavingsGoal, {
    description: 'Sets the monthly savings target (null clears it)',
  })
  @UseGuards(JwtAuthGuard)
  async setSavingsTarget(
    @CurrentUser() user: User,
    @Args('input') input: SetSavingsTargetInput,
  ): Promise<SavingsGoal> {
    await this.plans.setSavingsTarget(user.id, input.targetPct ?? null);
    return this.plans.savingsGoal(user.id);
  }
}
