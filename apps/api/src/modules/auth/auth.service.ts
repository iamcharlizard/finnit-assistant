import { Injectable, Logger } from '@nestjs/common';
import { ensureDefaultCashAccount } from '../accounts/default-cash';
import { JwtService } from '@nestjs/jwt';
import type { User as UserRow } from '@finnit/database';
import { PrismaService } from '../../services/prisma.service';
import {
  SignInInput,
  SignInWithGoogleInput,
  AppleIdentityTokenInput,
  AuthPayload,
  RefreshTokenInput,
  RequestPasswordResetInput,
  ResetPasswordInput,
  TokenValidationResult,
} from './dto/auth.dto';
import {
  ForbiddenError,
  UnauthorizedError,
  ValidationError,
  NotFoundError,
} from '../../common/exceptions/graphql-error.exception';
import { User, toUserModel } from '../../common/types/models/user.model';
import { hashPassword, verifyPassword } from '../../common/utils/password.util';
import {
  GoogleIdTokenVerifier,
  InvalidGoogleTokenError,
  type GoogleIdentity,
} from './google-id-token.verifier';
import {
  AppleIdTokenVerifier,
  InvalidAppleTokenError,
  type AppleIdentity,
} from './apple-id-token.verifier';
import { SessionsService, isSessionActive } from '../sessions/sessions.service';
import type { SessionClient } from '../sessions/session-client';

const UNKNOWN_CLIENT: SessionClient = { client: 'unknown' };

/** Access and refresh token payload. `ver` must match User.tokenVersion. */
export interface JwtAuthPayload {
  sub: string;
  email: string;
  ver?: number;
  /** Token kind; tokens issued before it existed have none. */
  typ?: 'access' | 'refresh';
  /** UserSession id; tokens issued before sessions existed have none. */
  sid?: string;
}

interface JwtResetPayload {
  userId: string;
  ver: number;
  typ: 'reset';
}

export const NO_ACCESS_MESSAGE =
  'Tu cuenta no tiene acceso a Finnit. Pide acceso al administrador.';

/** Apple shared no email, or a private relay one, and no user has it linked. */
export const APPLE_NOT_LINKED_MESSAGE =
  'Este Apple ID no está vinculado a una cuenta de Finnit. Entra con tu correo o con Google y vincúlalo en Ajustes.';

/** A user may hold a session: exists, is enabled, and the token is current. */
export function isSessionValid(
  user: Pick<UserRow, 'disabledAt' | 'tokenVersion'> | null,
  tokenVersion: number | undefined,
): boolean {
  // Tokens issued before tokenVersion existed carry no `ver`: version 0.
  return (
    !!user && !user.disabledAt && (tokenVersion ?? 0) === user.tokenVersion
  );
}

/**
 * Sign-in only: accounts are created by an admin (AdminUsersService).
 * Email/password works when the admin assigned a password; Google works
 * when the Google account's email matches an existing, enabled user.
 */
@Injectable()
export class AuthService {
  private readonly logger = new Logger(AuthService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly jwtService: JwtService,
    private readonly google: GoogleIdTokenVerifier,
    private readonly apple: AppleIdTokenVerifier,
    private readonly sessions: SessionsService,
  ) {}

  async signIn(
    input: SignInInput,
    client: SessionClient = UNKNOWN_CLIENT,
  ): Promise<AuthPayload> {
    const user = await this.prisma.user.findFirst({
      where: { email: { equals: input.email.trim(), mode: 'insensitive' } },
    });
    // Same error whether the email exists, has no password or is disabled.
    if (
      !user ||
      user.disabledAt ||
      !(await verifyPassword(input.password, user.passwordHash))
    ) {
      throw new UnauthorizedError('Invalid credentials');
    }
    return this.startSession(user, client);
  }

  async signInWithGoogle(
    input: SignInWithGoogleInput,
    client: SessionClient = UNKNOWN_CLIENT,
  ): Promise<AuthPayload> {
    if (!this.google.isConfigured) {
      throw new ForbiddenError('Google sign-in is not available');
    }
    let identity: GoogleIdentity;
    try {
      identity = await this.google.verify(input.idToken);
    } catch (error) {
      if (error instanceof InvalidGoogleTokenError) {
        this.logger.warn(`Rejected Google token: ${error.message}`);
        throw new UnauthorizedError('Invalid Google sign-in');
      }
      throw error;
    }
    if (!identity.emailVerified) {
      throw new UnauthorizedError('Your Google email is not verified');
    }
    if (input.nonce !== undefined && identity.nonce !== input.nonce) {
      throw new UnauthorizedError('Invalid Google sign-in');
    }

    const bySubject = await this.prisma.user.findUnique({
      where: { googleSubject: identity.subject },
    });
    const user =
      bySubject ??
      (await this.prisma.user.findFirst({
        where: {
          email: { equals: identity.email, mode: 'insensitive' },
          googleSubject: null,
        },
      }));
    if (!user || user.disabledAt) throw new ForbiddenError(NO_ACCESS_MESSAGE);

    // Links the account on first use and keeps its picture current.
    const picture = identity.picture ?? null;
    const linked =
      user.googleSubject && user.googlePictureUrl === picture
        ? user
        : await this.prisma.user.update({
            where: { id: user.id },
            data: {
              googleSubject: identity.subject,
              googlePictureUrl: picture,
              ...(user.googlePictureUrl !== picture &&
                !user.avatarKey && { avatarUpdatedAt: new Date() }),
            },
          });
    return this.startSession(linked, client);
  }

  /**
   * Signs in with Sign in with Apple. A linked Apple account gets in; on
   * first use, the email Apple shares links it when it matches an invited
   * user. A hidden (private relay) email never matches: that user links
   * Apple from settings while signed in (`linkApple`).
   */
  async signInWithApple(
    input: AppleIdentityTokenInput,
    client: SessionClient = UNKNOWN_CLIENT,
  ): Promise<AuthPayload> {
    const identity = await this.verifyApple(input);
    const bySubject = await this.prisma.user.findUnique({
      where: { appleSubject: identity.subject },
    });
    const byEmail =
      bySubject ??
      (identity.email && identity.emailVerified && !identity.isPrivateEmail
        ? await this.prisma.user.findFirst({
            where: {
              email: { equals: identity.email, mode: 'insensitive' },
              appleSubject: null,
            },
          })
        : null);
    if (!byEmail) {
      throw new ForbiddenError(
        identity.email && !identity.isPrivateEmail
          ? NO_ACCESS_MESSAGE
          : APPLE_NOT_LINKED_MESSAGE,
      );
    }
    if (byEmail.disabledAt) throw new ForbiddenError(NO_ACCESS_MESSAGE);
    const user = byEmail.appleSubject
      ? byEmail
      : await this.prisma.user.update({
          where: { id: byEmail.id },
          data: { appleSubject: identity.subject },
        });
    return this.startSession(user, client);
  }

  /** Links an Apple account to the signed-in user (any email, also hidden). */
  async linkApple(
    userId: string,
    input: AppleIdentityTokenInput,
  ): Promise<User> {
    const identity = await this.verifyApple(input);
    const owner = await this.prisma.user.findUnique({
      where: { appleSubject: identity.subject },
    });
    if (owner && owner.id !== userId) {
      throw new ValidationError(
        'Este Apple ID ya está vinculado a otra cuenta de Finnit.',
      );
    }
    const user = await this.prisma.user.update({
      where: { id: userId },
      data: { appleSubject: identity.subject },
    });
    return toUserModel(user);
  }

  /** Unlinks Apple; refused when it is the only way to sign in. */
  async unlinkApple(userId: string): Promise<User> {
    const user = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!user) throw new NotFoundError('User not found');
    if (!user.passwordHash && !user.googleSubject) {
      throw new ValidationError(
        'Apple es tu única forma de entrar: vincula Google o pide una contraseña antes de quitarlo.',
      );
    }
    const updated = await this.prisma.user.update({
      where: { id: userId },
      data: { appleSubject: null },
    });
    return toUserModel(updated);
  }

  private async verifyApple(
    input: AppleIdentityTokenInput,
  ): Promise<AppleIdentity> {
    let identity: AppleIdentity;
    try {
      identity = await this.apple.verify(input.identityToken);
    } catch (error) {
      if (error instanceof InvalidAppleTokenError) {
        this.logger.warn(`Rejected Apple token: ${error.message}`);
        throw new UnauthorizedError('Invalid Apple sign-in');
      }
      throw error;
    }
    if (input.nonce !== undefined && identity.nonce !== input.nonce) {
      throw new UnauthorizedError('Invalid Apple sign-in');
    }
    return identity;
  }

  async refreshToken(
    input: RefreshTokenInput,
    client: SessionClient = UNKNOWN_CLIENT,
  ): Promise<AuthPayload> {
    let payload: JwtAuthPayload;
    try {
      payload = this.jwtService.verify<JwtAuthPayload>(input.refreshToken);
    } catch {
      throw new UnauthorizedError('Invalid refresh token');
    }
    // Only refresh tokens (or older tokens without a kind) can be refreshed.
    if (!payload.sub || (payload.typ && payload.typ !== 'refresh')) {
      throw new UnauthorizedError('Invalid refresh token');
    }
    if (payload.sid) {
      const session = await this.sessions.find(payload.sid);
      if (
        !session ||
        !isSessionValid(session.user, payload.ver) ||
        !isSessionActive(session, session.user)
      ) {
        throw new UnauthorizedError('Invalid refresh token');
      }
      await this.sessions.touch(session.id, client);
      return {
        ...this.generateTokens(session.user, session.id),
        user: toUserModel(session.user),
      };
    }
    const user = await this.prisma.user.findUnique({
      where: { id: payload.sub },
    });
    if (!user || !isSessionValid(user, payload.ver)) {
      throw new UnauthorizedError('Invalid refresh token');
    }
    // Signed in before sessions existed: the sign-in becomes a session now,
    // so nobody is signed out by the deploy.
    const session = await this.sessions.start(user, client);
    return {
      ...this.generateTokens(user, session.id),
      user: toUserModel(user),
    };
  }

  async requestPasswordReset(
    input: RequestPasswordResetInput,
  ): Promise<boolean> {
    const user = await this.prisma.user.findFirst({
      where: { email: { equals: input.email.trim(), mode: 'insensitive' } },
    });

    if (!user || user.disabledAt) {
      // Don't reveal if user exists or not
      return true;
    }

    // Bound to the current tokenVersion: it stops working once used.
    const payload: JwtResetPayload = {
      userId: user.id,
      ver: user.tokenVersion,
      typ: 'reset',
    };
    const resetTokenJWT = this.jwtService.sign(payload, { expiresIn: '15m' });

    // TODO: Send email with reset link containing the resetTokenJWT
    // await this.emailService.sendPasswordResetEmail(user.email, resetTokenJWT);
    // Never log the token: anyone with log access could take over the account.
    void resetTokenJWT;

    return true;
  }

  async resetPassword(input: ResetPasswordInput): Promise<boolean> {
    try {
      const payload = this.jwtService.verify<JwtResetPayload>(input.token);
      if (payload.typ !== 'reset' || !payload.userId) {
        throw new ValidationError('Invalid or expired reset token');
      }

      const user = await this.prisma.user.findUnique({
        where: { id: payload.userId },
      });

      if (!user) {
        throw new NotFoundError('User not found');
      }
      if (user.disabledAt || user.tokenVersion !== payload.ver) {
        throw new ValidationError('Invalid or expired reset token');
      }

      // A new password closes every open session.
      await this.prisma.user.update({
        where: { id: user.id },
        data: {
          passwordHash: hashPassword(input.newPassword),
          tokenVersion: { increment: 1 },
        },
      });

      return true;
    } catch (error) {
      if (error instanceof NotFoundError) {
        throw error;
      }
      throw new ValidationError('Invalid or expired reset token');
    }
  }

  async validateToken(token: string): Promise<TokenValidationResult> {
    try {
      const payload = this.jwtService.verify<JwtAuthPayload>(token);
      if (!payload.sub || (payload.typ && payload.typ !== 'access')) {
        return { valid: false, message: 'Invalid token' };
      }
      const user = await this.prisma.user.findUnique({
        where: { id: payload.sub },
      });
      if (!isSessionValid(user, payload.ver)) {
        return { valid: false, message: 'Session ended' };
      }
      return { valid: true };
    } catch {
      return { valid: false, message: 'Invalid token' };
    }
  }

  async getCurrentUser(userId: string): Promise<User> {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
    });

    if (!user) {
      throw new NotFoundError('User not found');
    }

    return toUserModel(user);
  }

  private async startSession(
    user: UserRow,
    client: SessionClient,
  ): Promise<AuthPayload> {
    // Signing in during the grace period cancels a requested deletion.
    const cancelsDeletion = Boolean(user.deletionRequestedAt);
    await this.prisma.user.update({
      where: { id: user.id },
      data: {
        lastLoginAt: new Date(),
        ...(cancelsDeletion && {
          deletionRequestedAt: null,
          deleteAfter: null,
        }),
      },
    });
    if (cancelsDeletion) {
      this.logger.log(`Account deletion cancelled by sign-in (${user.id})`);
    }
    // Users created before it existed, or by a script.
    await ensureDefaultCashAccount(this.prisma, user.id, user.locale);
    const session = await this.sessions.start(user, client);
    return {
      ...this.generateTokens(user, session.id),
      user: toUserModel(user),
      ...(cancelsDeletion && { accountDeletionCancelled: true }),
    };
  }

  private generateTokens(
    user: Pick<UserRow, 'id' | 'email' | 'tokenVersion'>,
    sessionId: string,
  ) {
    const payload: JwtAuthPayload = {
      sub: user.id,
      email: user.email,
      ver: user.tokenVersion,
      sid: sessionId,
    };

    const accessToken = this.jwtService.sign(
      { ...payload, typ: 'access' },
      { expiresIn: '15m' },
    );

    const refreshToken = this.jwtService.sign(
      { ...payload, typ: 'refresh' },
      { expiresIn: '7d' },
    );

    return { accessToken, refreshToken };
  }
}
