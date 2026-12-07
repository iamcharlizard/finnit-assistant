import { UseGuards } from '@nestjs/common';
import { Args, Int, Query, Resolver } from '@nestjs/graphql';
import { AdminGuard } from '../../../common/guards/admin.guard';
import { JwtAuthGuard } from '../../../common/guards/jwt-auth.guard';
import { AdvisorUsageSummary } from './advisor-usage.dto';
import { AdvisorUsageService } from './advisor-usage.service';

/** Admin panel: the advisor's usage (Configuración global → IA). */
@Resolver()
@UseGuards(JwtAuthGuard, AdminGuard)
export class AdvisorUsageResolver {
  constructor(private readonly usage: AdvisorUsageService) {}

  @Query(() => AdvisorUsageSummary, {
    description:
      "Admin only. The advisor's messages, model calls and tokens in a month (YYYY-MM, Mexico City; default the current one), per model and per user",
  })
  advisorUsageSummary(
    @Args('month', { type: () => String, nullable: true }) month?: string,
    @Args('first', { type: () => Int, nullable: true, defaultValue: 50 })
    first?: number,
    @Args('after', { type: () => String, nullable: true }) after?: string,
  ): Promise<AdvisorUsageSummary> {
    return this.usage.summary(month, first, after);
  }
}
