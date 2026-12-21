import { Field, Float, InputType, Int, ObjectType } from '@nestjs/graphql';
import { IsInt, IsOptional, Max, Min } from 'class-validator';
import {
  SAVINGS_TARGET_MAX,
  SAVINGS_TARGET_MIN,
} from '../spending-plan.service';

@ObjectType({
  description:
    'The share of income the user wants to save each month, and what Finnit suggests from their habits (no AI)',
})
export class SavingsGoal {
  @Field(() => Int, {
    nullable: true,
    description: "The user's own target, %; null: the suggested one is used",
  })
  targetPct: number | null;

  @Field(() => Int, {
    nullable: true,
    description: 'What the spending plan suggests, %; null without income',
  })
  suggestedPct: number | null;

  @Field(() => String, {
    nullable: true,
    description:
      'Why: keep_current (already saves that much), step_up (one step over what they save now, 10–20 %) or fixed_costs_limit (fixed payments leave no more)',
  })
  suggestedSource: string | null;

  @Field(() => Float, {
    nullable: true,
    description: 'What they save now (income − spending, 6-month average), %',
  })
  currentPct: number | null;

  @Field({ description: 'The primary currency of the averages' })
  currency: string;
}

@InputType()
export class SetSavingsTargetInput {
  @Field(() => Int, {
    nullable: true,
    description: `Whole %, ${SAVINGS_TARGET_MIN}–${SAVINGS_TARGET_MAX}; null clears it (back to the suggested one)`,
  })
  @IsOptional()
  @IsInt()
  @Min(SAVINGS_TARGET_MIN)
  @Max(SAVINGS_TARGET_MAX)
  targetPct?: number | null;
}
