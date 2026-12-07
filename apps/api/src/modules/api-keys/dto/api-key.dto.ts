import { Field, ID, InputType, Int, ObjectType } from '@nestjs/graphql';
import {
  ArrayNotEmpty,
  IsArray,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  MaxLength,
  MinLength,
} from 'class-validator';
import type { ApiKey } from '@finnit/database';
import { API_KEY_SCOPES } from '../scopes';

/** How long a new key may live; null = never expires. */
export const API_KEY_EXPIRY_DAYS = [30, 90, 365] as const;
export const API_KEY_NAME_MAX = 60;

@ObjectType({
  description:
    'An API key for the developer REST API (/v1). The secret is never shown again after creation.',
})
export class ApiKeyInfo {
  @Field(() => ID)
  id: string;

  @Field()
  name: string;

  @Field({
    description: 'The first characters of the secret, to recognize the key',
  })
  prefix: string;

  @Field(() => [String], {
    description: `What the key may do: ${API_KEY_SCOPES.join(', ')}`,
  })
  scopes: string[];

  @Field()
  createdAt: Date;

  @Field(() => Date, {
    nullable: true,
    description: 'Last call made with it (updated at most once a minute)',
  })
  lastUsedAt: Date | null;

  @Field(() => Date, { nullable: true, description: 'Null: never expires' })
  expiresAt: Date | null;
}

@ObjectType({ description: 'A key just created, with its secret (shown once)' })
export class CreatedApiKey {
  @Field(() => ApiKeyInfo)
  key: ApiKeyInfo;

  @Field({
    description:
      'The secret to send as `Authorization: Bearer <secret>`. Only returned now: store it safely.',
  })
  secret: string;
}

@InputType()
export class CreateApiKeyInput {
  @Field({ description: 'What the key is for (1–60 characters)' })
  @IsString()
  @MinLength(1)
  @MaxLength(API_KEY_NAME_MAX)
  name: string;

  @Field(() => [String], {
    description: `At least one of: ${API_KEY_SCOPES.join(', ')}`,
  })
  @IsArray()
  @ArrayNotEmpty()
  @IsIn(API_KEY_SCOPES, { each: true })
  scopes: string[];

  @Field(() => Int, {
    nullable: true,
    description: 'Days until it expires: 30, 90 or 365; null = never',
  })
  @IsOptional()
  @IsInt()
  @IsIn(API_KEY_EXPIRY_DAYS)
  expiresInDays?: number | null;
}

/** Never the hash. */
export function toApiKeyInfo(row: ApiKey): ApiKeyInfo {
  return {
    id: row.id,
    name: row.name,
    prefix: row.prefix,
    scopes: row.scopes,
    createdAt: row.createdAt,
    lastUsedAt: row.lastUsedAt,
    expiresAt: row.expiresAt,
  };
}
