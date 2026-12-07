import { Field, Int, ObjectType } from '@nestjs/graphql';
import type { HealthFactorView } from '@finnit/rules/advisor-blocks';
import { JSONScalar } from '../../../common/scalars/json.scalar';

@ObjectType({
  description:
    'Financial health ("termómetro"): a 0–100 score from seven factors, computed by Finnit (no AI)',
})
export class FinancialHealth {
  @Field(() => Int, { description: '0–100' })
  score: number;

  @Field({ description: 'critical | fragile | stable | healthy | solid' })
  level: string;

  @Field({ description: '`low` with under two months of data, else `normal`' })
  confidence: string;

  @Field({ description: 'The primary currency the figures are in' })
  currency: string;

  @Field(() => JSONScalar, {
    description:
      'HealthFactorView[] (@finnit/rules/advisor-blocks): key, value, score, weight, status, lever',
  })
  factors: HealthFactorView[];

  @Field(() => [String], {
    description: 'Currencies left out of the figures (not converted)',
  })
  excludedCurrencies: string[];

  @Field()
  computedAt: Date;
}
