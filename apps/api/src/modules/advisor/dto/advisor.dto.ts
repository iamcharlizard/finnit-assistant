import { Field, ID, Int, ObjectType, registerEnumType } from '@nestjs/graphql';
import { AdvisorMessageRole, AdvisorMessageStatus } from '@finnit/database';
import { JSONScalar } from '../../../common/scalars/json.scalar';
import { PageInfo } from '../../../common/types/pagination.types';

registerEnumType(AdvisorMessageRole, { name: 'AdvisorMessageRole' });
registerEnumType(AdvisorMessageStatus, { name: 'AdvisorMessageStatus' });

@ObjectType({
  description:
    "The advisor for this user and client, and what's left of their quota",
})
export class AdvisorStatus {
  @Field({
    description: "The 'advisor' feature flag is on for this user and client",
  })
  enabled: boolean;

  @Field({ description: 'The user accepted how the advisor uses their data' })
  consented: boolean;

  @Field({
    description:
      'The financial_advisor AI feature is on and a model can answer',
  })
  aiAvailable: boolean;

  @Field(() => Int)
  dailyLimit: number;

  @Field(() => Int)
  dailyLeft: number;

  @Field(() => Int)
  monthlyLimit: number;

  @Field(() => Int)
  monthlyLeft: number;

  @Field({ description: 'Midnight in Mexico City' })
  dailyResetAt: Date;

  @Field({ description: 'The 1st of next month, midnight in Mexico City' })
  monthlyResetAt: Date;
}

@ObjectType()
export class AdvisorConversation {
  @Field(() => ID)
  id: string;

  @Field(() => String, { nullable: true })
  title: string | null;

  @Field()
  lastMessageAt: Date;

  @Field()
  createdAt: Date;
}

@ObjectType()
export class AdvisorConversationEdge {
  @Field(() => AdvisorConversation)
  node: AdvisorConversation;

  @Field()
  cursor: string;
}

@ObjectType()
export class AdvisorConversationConnection {
  @Field(() => [AdvisorConversationEdge])
  edges: AdvisorConversationEdge[];

  @Field(() => PageInfo)
  pageInfo: PageInfo;

  @Field(() => Int)
  totalCount: number;
}

@ObjectType()
export class AdvisorMessage {
  @Field(() => ID)
  id: string;

  @Field(() => Int)
  seq: number;

  @Field(() => AdvisorMessageRole)
  role: AdvisorMessageRole;

  @Field(() => String, { nullable: true })
  text: string | null;

  @Field(() => JSONScalar, {
    nullable: true,
    description: 'The answer to a question block: { questionId, optionIds }',
  })
  answer: unknown;

  @Field(() => JSONScalar, { nullable: true, description: 'AdvisorBlock[]' })
  blocks: unknown;

  @Field(() => JSONScalar, {
    nullable: true,
    description: 'AdvisorFacts: the figures the text cites as [[fN]]',
  })
  facts: unknown;

  @Field(() => AdvisorMessageStatus)
  status: AdvisorMessageStatus;

  @Field()
  createdAt: Date;
}

@ObjectType()
export class AdvisorMessageEdge {
  @Field(() => AdvisorMessage)
  node: AdvisorMessage;

  @Field()
  cursor: string;
}

@ObjectType()
export class AdvisorMessageConnection {
  @Field(() => [AdvisorMessageEdge])
  edges: AdvisorMessageEdge[];

  @Field(() => PageInfo)
  pageInfo: PageInfo;

  @Field(() => Int)
  totalCount: number;
}

@ObjectType({
  description: 'A confirmed or rejected action and its updated card',
})
export class AdvisorActionResult {
  @Field(() => ID)
  id: string;

  @Field({ description: 'proposed | confirmed | rejected | expired | failed' })
  status: string;

  @Field(() => JSONScalar, { description: 'The updated ActionBlock' })
  block: unknown;
}
