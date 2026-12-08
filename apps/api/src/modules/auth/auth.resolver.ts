import { Resolver, Mutation, Args, Query, Context } from '@nestjs/graphql';
import { UseGuards } from '@nestjs/common';
import { AuthService } from './auth.service';
import {
  AuthPayload,
  SignInInput,
  SignInWithGoogleInput,
  AppleIdentityTokenInput,
  RefreshTokenInput,
  RequestPasswordResetInput,
  ResetPasswordInput,
  SetPasswordInput,
  TokenValidationResult,
} from './dto/auth.dto';
import { Throttle } from '@nestjs/throttler';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { GqlThrottlerGuard } from '../../common/throttling/gql-throttler.guard';
import { limits } from '../../common/throttling/throttling';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import {
  User,
  toUserModel,
  type UserRecord,
} from '../../common/types/models/user.model';
import { sessionClientOf } from '../sessions/session-client';

type GqlRequest = Parameters<typeof sessionClientOf>[0];

@Resolver()
export class AuthResolver {
  constructor(private readonly authService: AuthService) {}

  @UseGuards(GqlThrottlerGuard)
  @Throttle(limits(10, 10))
  @Mutation(() => AuthPayload)
  async signIn(
    @Args('input') input: SignInInput,
    @Context('req') req?: GqlRequest,
  ): Promise<AuthPayload> {
    return this.authService.signIn(input, sessionClientOf(req));
  }

  @UseGuards(GqlThrottlerGuard)
  @Throttle(limits(10, 20))
  @Mutation(() => AuthPayload, {
    description:
      'Signs in with a Google ID token: a linked Google account (linkGoogle, any email), or on first use one whose email matches a user an admin added; it never creates accounts.',
  })
  async signInWithGoogle(
    @Args('input') input: SignInWithGoogleInput,
    @Context('req') req?: GqlRequest,
  ): Promise<AuthPayload> {
    return this.authService.signInWithGoogle(input, sessionClientOf(req));
  }

  @UseGuards(GqlThrottlerGuard)
  @Throttle(limits(10, 20))
  @Mutation(() => AuthPayload, {
    description:
      'Signs in with a Sign in with Apple identity token. Gets in when the Apple account is linked, or on first use when the email Apple shares matches a user an admin added; it never creates accounts.',
  })
  async signInWithApple(
    @Args('input') input: AppleIdentityTokenInput,
    @Context('req') req?: GqlRequest,
  ): Promise<AuthPayload> {
    return this.authService.signInWithApple(input, sessionClientOf(req));
  }

  @UseGuards(JwtAuthGuard)
  @Mutation(() => User, {
    description:
      'Links an Apple account to the signed-in user, so Sign in with Apple works even with a hidden email',
  })
  async linkApple(
    @CurrentUser() user: UserRecord,
    @Args('input') input: AppleIdentityTokenInput,
  ): Promise<User> {
    return this.authService.linkApple(user.id, input);
  }

  @UseGuards(JwtAuthGuard)
  @Mutation(() => User, {
    description:
      'Unlinks the Apple account. Refused (VALIDATION_ERROR, extensions.reason onlyWay) when it is the only way to sign in.',
  })
  async unlinkApple(@CurrentUser() user: UserRecord): Promise<User> {
    return this.authService.unlinkApple(user.id);
  }

  @UseGuards(JwtAuthGuard, GqlThrottlerGuard)
  @Throttle(limits(10, 20))
  @Mutation(() => User, {
    description:
      'Sets or changes the password (the current one is required when there is one). Open sessions stay, and Google/Apple stay linked. Refusals: VALIDATION_ERROR with extensions.reason currentPasswordRequired, currentPasswordInvalid, passwordTooShort or passwordTooLong; TOO_MANY_REQUESTS after 5 wrong current passwords in 15 minutes.',
  })
  async setPassword(
    @CurrentUser() user: UserRecord,
    @Args('input') input: SetPasswordInput,
  ): Promise<User> {
    return this.authService.setPassword(user.id, input);
  }

  @UseGuards(JwtAuthGuard)
  @Mutation(() => User, {
    description:
      'Links a Google account (any verified email) to the signed-in user. Refusals: VALIDATION_ERROR with extensions.reason googleLinkedElsewhere or googleUnverified.',
  })
  async linkGoogle(
    @CurrentUser() user: UserRecord,
    @Args('input') input: SignInWithGoogleInput,
  ): Promise<User> {
    return this.authService.linkGoogle(user.id, input);
  }

  @UseGuards(JwtAuthGuard)
  @Mutation(() => User, {
    description:
      'Unlinks the Google account. Refused (VALIDATION_ERROR, extensions.reason onlyWay) when it is the only way to sign in.',
  })
  async unlinkGoogle(@CurrentUser() user: UserRecord): Promise<User> {
    return this.authService.unlinkGoogle(user.id);
  }

  @UseGuards(GqlThrottlerGuard)
  @Throttle(limits(30, 60))
  @Mutation(() => AuthPayload)
  async refreshToken(
    @Args('input') input: RefreshTokenInput,
    @Context('req') req?: GqlRequest,
  ): Promise<AuthPayload> {
    return this.authService.refreshToken(input, sessionClientOf(req));
  }

  @UseGuards(GqlThrottlerGuard)
  @Throttle(limits(5, 5))
  @Mutation(() => Boolean)
  async requestPasswordReset(
    @Args('input') input: RequestPasswordResetInput,
  ): Promise<boolean> {
    return this.authService.requestPasswordReset(input);
  }

  @UseGuards(GqlThrottlerGuard)
  @Throttle(limits(5, 10))
  @Mutation(() => Boolean)
  async resetPassword(
    @Args('input') input: ResetPasswordInput,
  ): Promise<boolean> {
    return this.authService.resetPassword(input);
  }

  @UseGuards(GqlThrottlerGuard)
  @Throttle(limits(10, 30))
  @Query(() => TokenValidationResult)
  async validateToken(
    @Args('token') token: string,
  ): Promise<TokenValidationResult> {
    return this.authService.validateToken(token);
  }

  @Query(() => User)
  @UseGuards(JwtAuthGuard)
  me(@CurrentUser() user: UserRecord): User {
    return toUserModel(user);
  }
}
