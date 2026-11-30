import { Field, ID, InputType, Int, ObjectType } from '@nestjs/graphql';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsDate,
  IsInt,
  IsObject,
  IsOptional,
  IsString,
  MaxLength,
  ValidateNested,
} from 'class-validator';

import { JSONScalar } from '../../../common/scalars/json.scalar';

@ObjectType()
export class SyncRow {
  @Field({ description: 'The table ("Transaction", "Account"…)' })
  entity: string;

  @Field(() => ID)
  id: string;

  @Field(() => Int)
  version: number;

  @Field(() => JSONScalar, { description: 'The row as the device keeps it' })
  data: Record<string, unknown>;
}

@ObjectType()
export class SyncDeletion {
  @Field()
  entity: string;

  @Field(() => ID)
  id: string;

  @Field(() => Int)
  version: number;
}

@ObjectType({
  description:
    'A page of what changed since the cursor (the first one: everything)',
})
export class SyncPage {
  @Field(() => [SyncRow])
  rows: SyncRow[];

  @Field(() => [SyncDeletion])
  tombstones: SyncDeletion[];

  @Field({
    description:
      'Pass it back for the next page (and keep it for the next pull)',
  })
  cursor: string;

  @Field({ description: 'More pages in this pull' })
  hasMore: boolean;

  @Field(() => String, {
    nullable: true,
    description: 'The table being sent (progress)',
  })
  entity?: string | null;

  @Field(() => Int)
  entityIndex: number;

  @Field(() => Int)
  entityCount: number;

  @Field({
    description:
      "The server's clock when it answered (devices compare it with theirs)",
  })
  serverTime: Date;

  @Field({
    description:
      'The cursor is older than what the server keeps: the device downloads everything again (its pending changes stay)',
  })
  reset: boolean;
}

@InputType()
export class SyncOpInput {
  @Field(() => ID, {
    description: 'Unique per change: sending it again returns its first answer',
  })
  @IsString()
  @MaxLength(64)
  opId: string;

  @Field()
  @IsString()
  @MaxLength(64)
  entity: string;

  @Field({ description: 'create, update, delete or a command' })
  @IsString()
  @MaxLength(64)
  kind: string;

  @Field(() => ID, { nullable: true })
  @IsOptional()
  @IsString()
  entityId?: string | null;

  @Field(() => JSONScalar, { nullable: true })
  @IsOptional()
  @IsObject()
  args?: Record<string, unknown> | null;

  @Field(() => Int, { nullable: true })
  @IsOptional()
  @IsInt()
  baseVersion?: number | null;

  @Field(() => JSONScalar, { nullable: true })
  @IsOptional()
  @IsObject()
  baseValues?: Record<string, unknown> | null;

  @Field({ description: 'When the device made the change' })
  @Type(() => Date)
  @IsDate()
  clientWrittenAt: Date;
}

@InputType()
export class SyncPushInput {
  @Field()
  @IsString()
  @MaxLength(64)
  deviceId: string;

  @Field(() => [SyncOpInput])
  @ArrayMaxSize(100)
  @ValidateNested({ each: true })
  @Type(() => SyncOpInput)
  ops: SyncOpInput[];
}

@ObjectType()
export class SyncOpResultType {
  @Field(() => ID)
  opId: string;

  @Field({ description: 'APPLIED, CONFLICT, REJECTED or RETRY' })
  status: string;

  @Field(() => String, { nullable: true })
  code?: string | null;

  @Field(() => String, { nullable: true })
  message?: string | null;

  @Field(() => SyncRow, {
    nullable: true,
    description: 'CONFLICT: the row on the server now',
  })
  serverRow?: SyncRow | null;

  @Field(() => Boolean, {
    nullable: true,
    description: 'CONFLICT: it was deleted on the server',
  })
  deleted?: boolean | null;

  @Field(() => ID, {
    nullable: true,
    description:
      "APPLIED: the server's id of the row the change made, when it isn't the device's (a contact that already existed, a restored row)",
  })
  realId?: string | null;

  @Field(() => Int, {
    nullable: true,
    description:
      'APPLIED: the version the row has after the change (the device stops replaying it once its copy has that version)',
  })
  version?: number | null;
}
