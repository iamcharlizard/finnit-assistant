import { ObjectType, Field, InputType } from '@nestjs/graphql';
import { IsEmail, IsOptional, IsString, MaxLength } from 'class-validator';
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
  // No length decorators: the service checks 10–128, so the reason is typed.
  @IsString()
  newPassword: string;
}

@ObjectType()
export class TokenValidationResult {
  @Field()
  valid: boolean;

  @Field({ nullable: true })
  message?: string;
}

@InputType({
  description:
    'Sets or changes the signed-in user password. Refusals carry extensions.reason: currentPasswordRequired, currentPasswordInvalid, passwordTooShort, passwordTooLong.',
})
export class SetPasswordInput {
  @Field(() => String, {
    nullable: true,
    description:
      'Required when the user already has a password; ignored when they have none (signed in with Google or Apple)',
  })
  @IsOptional()
  @IsString()
  currentPassword?: string | null;

  @Field({
    description:
      '10 to 128 characters (checked by the service, so the refusal carries its reason)',
  })
  // No length decorators: the service checks it, so the reason is typed.
  @IsString()
  newPassword: string;
}
