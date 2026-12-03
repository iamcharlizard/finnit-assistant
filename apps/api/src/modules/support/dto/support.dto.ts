import {
  ArgsType,
  Field,
  ID,
  InputType,
  Int,
  ObjectType,
  registerEnumType,
} from '@nestjs/graphql';
import {
  IsEmail,
  IsEnum,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';
import { SupportRequestStatus, SupportTopic } from '@finnit/database';
import { PageInfo } from '../../../common/types/pagination.types';
import { APP_LOCALES, type AppLocale } from '../../translation/locale';

registerEnumType(SupportTopic, {
  name: 'SupportTopic',
  description: 'What a support request is about',
});
registerEnumType(SupportRequestStatus, {
  name: 'SupportRequestStatus',
  description: 'How admins are handling a support request',
});

export const SUPPORT_NAME_MAX = 120;
export const SUPPORT_EMAIL_MAX = 254;
export const SUPPORT_MESSAGE_MAX = 4000;
export const SUPPORT_NOTE_MAX = 4000;

@InputType()
export class CreateSupportRequestInput {
  @Field()
  @IsString()
  @MinLength(1)
  @MaxLength(SUPPORT_NAME_MAX)
  name: string;

  @Field()
  @IsEmail()
  @MaxLength(SUPPORT_EMAIL_MAX)
  email: string;

  @Field(() => SupportTopic)
  @IsEnum(SupportTopic)
  topic: SupportTopic;

  @Field()
  @IsString()
  @MinLength(1)
  @MaxLength(SUPPORT_MESSAGE_MAX)
  message: string;

  @Field({
    nullable: true,
    description: "Language the page was in: 'es' or 'en'",
  })
  @IsOptional()
  @IsIn(APP_LOCALES)
  locale?: AppLocale;
}

@ObjectType()
export class CreateSupportRequestResult {
  @Field({ description: 'True once the request is stored.' })
  ok: boolean;
}

@InputType()
export class UpdateSupportRequestInput {
  @Field(() => SupportRequestStatus, { nullable: true })
  @IsOptional()
  @IsEnum(SupportRequestStatus)
  status?: SupportRequestStatus;

  @Field({
    nullable: true,
    description: 'Admins only; an empty text clears it.',
  })
  @IsOptional()
  @IsString()
  @MaxLength(SUPPORT_NOTE_MAX)
  internalNote?: string;
}

@ObjectType()
export class SupportRequest {
  @Field(() => ID)
  id: string;

  @Field()
  name: string;

  @Field()
  email: string;

  @Field(() => SupportTopic)
  topic: SupportTopic;

  @Field()
  message: string;

  @Field(() => SupportRequestStatus)
  status: SupportRequestStatus;

  @Field({ nullable: true })
  internalNote?: string;

  @Field(() => ID, {
    nullable: true,
    description: 'The Finnit user with that email, if any.',
  })
  userId?: string;

  @Field({ nullable: true })
  locale?: string;

  @Field()
  createdAt: Date;

  @Field()
  updatedAt: Date;
}

@ObjectType()
export class SupportRequestEdge {
  @Field(() => SupportRequest)
  node: SupportRequest;

  @Field()
  cursor: string;
}

@ObjectType()
export class SupportRequestConnection {
  @Field(() => [SupportRequestEdge])
  edges: SupportRequestEdge[];

  @Field(() => PageInfo)
  pageInfo: PageInfo;

  @Field(() => Int)
  totalCount: number;
}

@ArgsType()
export class SupportRequestsArgs {
  @Field(() => Int, { nullable: true, defaultValue: 50 })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(200)
  first?: number;

  @Field({ nullable: true })
  @IsOptional()
  @IsString()
  after?: string;

  @Field(() => SupportRequestStatus, { nullable: true })
  @IsOptional()
  @IsEnum(SupportRequestStatus)
  status?: SupportRequestStatus;

  @Field(() => SupportTopic, { nullable: true })
  @IsOptional()
  @IsEnum(SupportTopic)
  topic?: SupportTopic;
}
