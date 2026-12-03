import { Field, InputType, ObjectType } from '@nestjs/graphql';
import {
  IsBoolean,
  IsIn,
  IsOptional,
  IsString,
  MaxLength,
} from 'class-validator';

export const PUSH_PLATFORMS = ['ios', 'android'] as const;
export type PushPlatform = (typeof PUSH_PLATFORMS)[number];

@InputType()
export class RegisterPushDeviceInput {
  @Field({ description: 'Expo push token (ExponentPushToken[…])' })
  @IsString()
  @MaxLength(255)
  token: string;

  @Field({ description: "'ios' or 'android'" })
  @IsString()
  @IsIn(PUSH_PLATFORMS)
  platform: string;
}

@ObjectType({
  description: 'Which groups of notifications reach the phone as push',
})
export class PushPreferences {
  @Field({ description: 'Credit card reminders (cut-off, due, unpaid)' })
  cards: boolean;

  @Field({ description: 'Payments: debts, recurring payments, budgets' })
  payments: boolean;

  @Field({
    description:
      'Banks: sync results, balance differences, cancelled movements',
  })
  banks: boolean;

  @Field({
    description: 'Movements: to categorize, imports read, summaries',
  })
  movements: boolean;

  @Field({
    description: 'Support: new requests from the support page (admins only)',
  })
  support: boolean;
}

@InputType()
export class UpdatePushPreferencesInput {
  @Field({ nullable: true })
  @IsOptional()
  @IsBoolean()
  cards?: boolean;

  @Field({ nullable: true })
  @IsOptional()
  @IsBoolean()
  payments?: boolean;

  @Field({ nullable: true })
  @IsOptional()
  @IsBoolean()
  banks?: boolean;

  @Field({ nullable: true })
  @IsOptional()
  @IsBoolean()
  movements?: boolean;

  @Field({ nullable: true })
  @IsOptional()
  @IsBoolean()
  support?: boolean;
}
