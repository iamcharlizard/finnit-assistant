import { Field, InputType, Int, ObjectType } from '@nestjs/graphql';
import { IsBoolean, IsInt, IsOptional, Max, Min } from 'class-validator';

/** Highest advisor quota an admin can set (per day or per month). */
export const MAX_ADVISOR_MESSAGES = 10_000;

@ObjectType({
  description:
    'Admin only. Settings for the whole platform ("Configuración global")',
})
export class GlobalSettings {
  @Field({
    description:
      'Bank syncs (scheduled and manual) and new bank connections are allowed',
  })
  bankSyncEnabled: boolean;

  @Field(() => Int, {
    description:
      'AI advisor: messages per user per day (Mexico City), unless the user has their own limit',
  })
  advisorDailyMessages: number;

  @Field(() => Int, {
    description:
      'AI advisor: messages per user per month, unless the user has their own limit',
  })
  advisorMonthlyMessages: number;

  @Field({ nullable: true })
  updatedByName?: string;

  @Field({ nullable: true })
  updatedAt?: Date;
}

@InputType()
export class UpdateGlobalSettingsInput {
  @Field({ nullable: true })
  @IsOptional()
  @IsBoolean()
  bankSyncEnabled?: boolean;

  @Field(() => Int, { nullable: true })
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(MAX_ADVISOR_MESSAGES)
  advisorDailyMessages?: number;

  @Field(() => Int, { nullable: true })
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(MAX_ADVISOR_MESSAGES)
  advisorMonthlyMessages?: number;
}
