import { Field, Float, ID, Int, ObjectType } from '@nestjs/graphql';
import { AiProvider } from '@finnit/database';
import { PageInfo } from '../../../common/types/pagination.types';
import '../../ai/dto/ai-model.dto'; // registers the AiProvider enum

/** The month's totals across every user (admin view of the advisor's cost). */
@ObjectType()
export class AdvisorUsageTotals {
  @Field(() => Int, { description: 'User messages counted toward the quota' })
  messages: number;

  @Field(() => Int, { description: 'Model calls (one AdvisorUsage row each)' })
  calls: number;

  @Field(() => Float)
  inputTokens: number;

  @Field(() => Float)
  outputTokens: number;

  @Field(() => Float)
  cachedTokens: number;

  @Field(() => Int, { description: 'Calls that ended in error or timeout' })
  errors: number;

  @Field(() => Int, { nullable: true, description: 'Null without calls' })
  averageLatencyMs: number | null;
}

@ObjectType()
export class AdvisorModelUsage {
  @Field(() => AiProvider)
  provider: AiProvider;

  @Field()
  modelId: string;

  @Field(() => Int)
  calls: number;

  @Field(() => Float)
  inputTokens: number;

  @Field(() => Float)
  outputTokens: number;

  @Field(() => Float)
  cachedTokens: number;

  @Field(() => Int)
  errors: number;
}

@ObjectType()
export class AdvisorUserUsage {
  @Field(() => ID)
  userId: string;

  @Field({ description: 'Empty when the user no longer exists' })
  name: string;

  @Field()
  email: string;

  @Field(() => Int)
  messages: number;

  @Field(() => Int)
  calls: number;

  @Field(() => Float)
  inputTokens: number;

  @Field(() => Float)
  outputTokens: number;

  @Field(() => Date, { nullable: true })
  lastUsedAt: Date | null;
}

@ObjectType()
export class AdvisorUserUsageEdge {
  @Field(() => AdvisorUserUsage)
  node: AdvisorUserUsage;

  @Field()
  cursor: string;
}

@ObjectType()
export class AdvisorUserUsageConnection {
  @Field(() => [AdvisorUserUsageEdge])
  edges: AdvisorUserUsageEdge[];

  @Field(() => PageInfo)
  pageInfo: PageInfo;

  @Field(() => Int)
  totalCount: number;
}

@ObjectType()
export class AdvisorUsageSummary {
  @Field({ description: 'YYYY-MM (Mexico City)' })
  month: string;

  @Field(() => AdvisorUsageTotals)
  totals: AdvisorUsageTotals;

  @Field(() => [AdvisorModelUsage], { description: 'Most tokens first' })
  models: AdvisorModelUsage[];

  @Field(() => AdvisorUserUsageConnection, {
    description: 'Most tokens (input + output) first',
  })
  users: AdvisorUserUsageConnection;
}
