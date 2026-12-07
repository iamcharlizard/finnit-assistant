import { UseGuards } from '@nestjs/common';
import { Query, Resolver } from '@nestjs/graphql';
import type { User } from '@finnit/database';
import { healthBlock } from '@finnit/rules/financial-health';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { FinancialHealth } from './dto/financial-health.dto';
import { FinancialHealthService } from './financial-health.service';

/** The health thermometer on Inicio: any signed-in user, no feature flag. */
@Resolver()
export class FinancialHealthResolver {
  constructor(private readonly health: FinancialHealthService) {}

  @Query(() => FinancialHealth)
  @UseGuards(JwtAuthGuard)
  async financialHealth(@CurrentUser() user: User): Promise<FinancialHealth> {
    const report = await this.health.compute(user.id);
    const block = healthBlock(report.result, 'health');
    return {
      score: report.result.score,
      level: report.result.level,
      confidence: report.result.confidence,
      currency: report.result.currency,
      factors: block.factors,
      excludedCurrencies: report.excludedCurrencies,
      computedAt: report.computedAt,
    };
  }
}
