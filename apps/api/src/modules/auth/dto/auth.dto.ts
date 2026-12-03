import { ObjectType, Field, InputType } from '@nestjs/graphql';
import {
  IsEmail,
  IsOptional,
  IsString,
  MinLength,
  MaxLength,
} from 'class-validator';
import { User } from '../../../common/types/models/user.model';

@ObjectType()
export class AuthPayload {
  @Field()
  accessToken: string;

  @Field()
  refreshToken: string;

  @Field(() => User)
  user: User;

  @Field({
    nullable: true,
    description:
      'True when this sign-in cancelled a pending account deletion (clients tell the user)',
  })
  accountDeletionCancelled?: boolean;
}

@InputType()
export class SignInInput {
  @Field()
  @IsEmail()
  email: string;

  @Field()
  @IsString()
  password: string;
}

@InputType()
export class SignInWithGoogleInput {
  @Field({ description: 'ID token returned by Google Sign-In' })
  @IsString()
  @MaxLength(4096)
  idToken: string;

  @Field({
    nullable: true,
    description: 'Nonce sent to Google; when given it must match the token',
  })
  @IsOptional()
  @IsString()
  @MaxLength(256)
  nonce?: string;
}

@InputType()
export class AppleIdentityTokenInput {
  @Field({ description: 'Identity token returned by Sign in with Apple' })
  @IsString()
  @MaxLength(4096)
  identityToken: string;

  @Field({
    nullable: true,
    description: 'Nonce sent to Apple; when given it must match the token',
  })
  @IsOptional()
  @IsString()
  @MaxLength(256)
  nonce?: string;
}

@InputType()
export class RefreshTokenInput {
  @Field()
  @IsString()
  refreshToken: string;
}

@InputType()
export class RequestPasswordResetInput {
  @Field()
  @IsEmail()
  email: string;
}

@InputType()
export class ResetPasswordInput {
  @Field()
  @IsString()
  token: string;

  @Field()
  @IsString()
  @MinLength(8)
  @MaxLength(100)
  newPassword: string;
}

@ObjectType()
export class TokenValidationResult {
  @Field()
  valid: boolean;

  @Field({ nullable: true })
  message?: string;
}
