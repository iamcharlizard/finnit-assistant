import {
  Field,
  ID,
  InputType,
  ObjectType,
  registerEnumType,
} from '@nestjs/graphql';
import {
  ArrayMaxSize,
  IsArray,
  IsEnum,
  IsOptional,
  IsString,
  MaxLength,
} from 'class-validator';
import { FeatureFlagMode } from '@finnit/database';

registerEnumType(FeatureFlagMode, {
  name: 'FeatureFlagMode',
  description:
    'off: nobody; users: only the listed users; everyone: every user (platform and app version still apply)',
});

@ObjectType({ description: 'A user a feature is turned on for' })
export class FeatureFlagMember {
  @Field(() => ID)
  id: string;

  @Field()
  name: string;

  @Field()
  email: string;
}

@ObjectType({
  description:
    'Admin only. A feature being rolled out in this environment ("Funciones")',
})
export class FeatureFlag {
  @Field()
  key: string;

  @Field()
  description: string;

  @Field(() => FeatureFlagMode)
  mode: FeatureFlagMode;

  @Field(() => [String], {
    description: "'web' | 'ios' | 'android'; empty: every platform",
  })
  platforms: string[];

  @Field({
    nullable: true,
    description: 'Phones only: the oldest app version that gets it',
  })
  minAppVersion?: string;

  @Field(() => [FeatureFlagMember], {
    description: 'Who gets it in the users mode',
  })
  users: FeatureFlagMember[];

  @Field()
  updatedAt: Date;
}

@InputType()
export class UpdateFeatureFlagInput {
  @Field(() => FeatureFlagMode)
  @IsEnum(FeatureFlagMode)
  mode: FeatureFlagMode;

  @Field(() => [String], { description: 'Empty: every platform' })
  @IsArray()
  @ArrayMaxSize(3)
  @IsString({ each: true })
  platforms: string[];

  @Field(() => String, {
    nullable: true,
    description: 'e.g. "2.4.0"; empty or null: any version',
  })
  @IsOptional()
  @IsString()
  @MaxLength(20)
  minAppVersion?: string | null;
}
