import { Field, ID, InputType, ObjectType } from '@nestjs/graphql';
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

  @Field({
    nullable: true,
    description: 'The phone\'s name (e.g. "iPhone de Ana")',
  })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  deviceName?: string;

  @Field({ nullable: true, description: 'Model (e.g. "iPhone 17 Pro")' })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  model?: string;

  @Field({ nullable: true, description: 'Operating system version' })
  @IsOptional()
  @IsString()
  @MaxLength(40)
  osVersion?: string;

  @Field({
    nullable: true,
    description: 'App version and build (e.g. "1.4.0 (52)")',
  })
  @IsOptional()
  @IsString()
  @MaxLength(40)
  appVersion?: string;
}

/** Longest title and body a test push takes. */
export const TEST_PUSH_TITLE_MAX = 100;
export const TEST_PUSH_BODY_MAX = 300;

export const TEST_PUSH_STATUSES = ['ok', 'error'] as const;
export type TestPushStatus = (typeof TEST_PUSH_STATUSES)[number];

@ObjectType({ description: "A test push's outcome for one phone" })
export class TestPushResult {
  @Field(() => ID)
  deviceId: string;

  @Field({ description: "'ok' (Expo accepted it) or 'error'" })
  status: TestPushStatus;

  @Field(() => String, {
    nullable: true,
    description:
      "Expo's error (e.g. DeviceNotRegistered: the phone is forgotten)",
  })
  error?: string | null;

  @Field(() => String, {
    nullable: true,
    description: "Expo's ticket id, when accepted",
  })
  ticketId?: string | null;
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
