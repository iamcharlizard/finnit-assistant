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
  SetPasswordInput,
  TokenValidationResult,
} from './dto/auth.dto';
import {
  ForbiddenError,
  UnauthorizedError,
  NotFoundError,
  SignInMethodError,
  TooManyRequestsError,
} from '../../common/exceptions/graphql-error.exception';
import { User, toUserModel } from '../../common/types/models/user.model';
import {
  MIN_PASSWORD_LENGTH,
  hashPassword,
  verifyPassword,
} from '../../common/utils/password.util';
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
import { MailService } from '../mail/mail.service';
import {
  PASSWORD_RESET_MINUTES,
  passwordResetEmail,
  passwordResetLink,
} from './password-reset-email';

const UNKNOWN_CLIENT: SessionClient = { client: 'unknown' };

/** Longest password a user can set themselves. */
export const MAX_PASSWORD_LENGTH = 128;
/** Wrong current passwords allowed per user within the window (setPassword). */
export const MAX_CURRENT_PASSWORD_FAILURES = 5;
/** How long wrong current passwords are remembered, per user. */
export const CURRENT_PASSWORD_WINDOW_MS = 15 * 60 * 1000;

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
 * Email/password works once the admin or the user (setPassword) set a
 * password; Google and Apple work when linked (any email, linkGoogle /
 * linkApple) or, on first use, when their email matches an enabled user.
 * Every method works alongside the others.
 */
@Injectable()
export class AuthService {
  private readonly logger = new Logger(AuthService.name);
  /**
   * Wrong current passwords per user (setPassword), in memory: one API
   * instance runs per environment, and a restart only forgets the counts.
   */
  private readonly passwordFailures = new Map<
    string,
    { count: number; resetAt: number }
  >();

  /** The clock for the failure window; tests replace it. */
  now: () => number = Date.now;

  constructor(
    private readonly prisma: PrismaService,
    private readonly jwtService: JwtService,
    private readonly google: GoogleIdTokenVerifier,
    private readonly apple: AppleIdTokenVerifier,
    private readonly sessions: SessionsService,
    private readonly mail: MailService,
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
    const identity = await this.verifyGoogle(input);
    if (!identity.emailVerified) {
      throw new UnauthorizedError('Your Google email is not verified');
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
      throw new SignInMethodError(
        'appleLinkedElsewhere',
        'This Apple ID is already linked to another Finnit account',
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
      throw new SignInMethodError(
        'onlyWay',
        'Apple is your only way to sign in: set a password or link Google before removing it',
      );
    }
    const updated = await this.prisma.user.update({
      where: { id: userId },
      data: { appleSubject: null },
    });
    return toUserModel(updated);
  }

  /**
   * Sets or changes the signed-in user's password. With a password already
   * set, the current one must be given; without one (Google/Apple only) the
   * session is proof enough. Open sessions stay, and Google/Apple stay linked.
   */
  async setPassword(userId: string, input: SetPasswordInput): Promise<User> {
    const user = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!user) throw new NotFoundError('User not found');

    const next = input.newPassword ?? '';
    if (next.length < MIN_PASSWORD_LENGTH) {
      throw new SignInMethodError(
        'passwordTooShort',
        `The password must have at least ${MIN_PASSWORD_LENGTH} characters`,
      );
    }
    if (next.length > MAX_PASSWORD_LENGTH) {
      throw new SignInMethodError(
        'passwordTooLong',
        `The password can have at most ${MAX_PASSWORD_LENGTH} characters`,
      );
    }

    if (user.passwordHash) {
      const current = input.currentPassword ?? '';
      if (!current) {
        throw new SignInMethodError(
          'currentPasswordRequired',
          'Enter your current password',
        );
      }
      if (this.passwordBlocked(userId)) throw new TooManyRequestsError();
      // Longer than anything settable: wrong without hashing it.
      const ok =
        current.length <= 1024 &&
        (await verifyPassword(current, user.passwordHash));
      if (!ok) {
        this.passwordFailed(userId);
        throw new SignInMethodError(
          'currentPasswordInvalid',
          'The current password is not correct',
        );
      }
      this.passwordFailures.delete(userId);
    }

    // No tokenVersion bump: the user chose to keep their open sessions.
    const updated = await this.prisma.user.update({
      where: { id: userId },
      data: { passwordHash: hashPassword(next) },
    });
    return toUserModel(updated);
  }

  /**
   * Links a Google account to the signed-in user. Any verified Google email
   * works, also one that isn't the account's.
   */
  async linkGoogle(
    userId: string,
    input: SignInWithGoogleInput,
  ): Promise<User> {
    const identity = await this.verifyGoogle(input);
    if (!identity.emailVerified) {
      throw new SignInMethodError(
        'googleUnverified',
        'Your Google email is not verified',
      );
    }
    const owner = await this.prisma.user.findUnique({
      where: { googleSubject: identity.subject },
    });
    if (owner && owner.id !== userId) throw googleLinkedElsewhere();
    const user = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!user) throw new NotFoundError('User not found');

    const picture = identity.picture ?? null;
    try {
      const updated = await this.prisma.user.update({
        where: { id: userId },
        data: {
          googleSubject: identity.subject,
          googlePictureUrl: picture,
          ...(user.googlePictureUrl !== picture &&
            !user.avatarKey && { avatarUpdatedAt: new Date() }),
        },
      });
      return toUserModel(updated);
    } catch (error) {
      // Linked by another user between the check and the write.
      if ((error as { code?: string } | null)?.code === 'P2002') {
        throw googleLinkedElsewhere();
      }
      throw error;
    }
  }

  /** Unlinks Google; refused when it is the only way to sign in. */
  async unlinkGoogle(userId: string): Promise<User> {
    const user = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!user) throw new NotFoundError('User not found');
    if (!user.passwordHash && !user.appleSubject) {
      throw new SignInMethodError(
        'onlyWay',
        'Google is your only way to sign in: set a password or link Apple before removing it',
      );
    }
    const updated = await this.prisma.user.update({
      where: { id: userId },
      data: {
        googleSubject: null,
        googlePictureUrl: null,
        // The Google picture was the one shown: clients refresh the avatar.
        ...(user.googlePictureUrl &&
          !user.avatarKey && { avatarUpdatedAt: new Date() }),
      },
    });
    return toUserModel(updated);
  }

  private passwordBlocked(userId: string): boolean {
    const entry = this.passwordFailures.get(userId);
    if (!entry) return false;
    if (entry.resetAt <= this.now()) {
      this.passwordFailures.delete(userId);
      return false;
    }
    return entry.count >= MAX_CURRENT_PASSWORD_FAILURES;
  }

  private passwordFailed(userId: string): void {
    const entry = this.passwordFailures.get(userId);
    if (entry && entry.resetAt > this.now()) entry.count += 1;
    else {
      this.passwordFailures.set(userId, {
        count: 1,
        resetAt: this.now() + CURRENT_PASSWORD_WINDOW_MS,
      });
    }
  }

  /** A Google ID token checked (audience, signature, nonce); not its email. */
  private async verifyGoogle(
    input: SignInWithGoogleInput,
  ): Promise<GoogleIdentity> {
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
    // A null nonce (GraphQL clients may send one) means none was given.
    if (input.nonce != null && identity.nonce !== input.nonce) {
      throw new UnauthorizedError('Invalid Google sign-in');
    }
    return identity;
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
    // A null nonce (GraphQL clients may send one) means none was given.
    if (input.nonce != null && identity.nonce !== input.nonce) {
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

    // Bound to the current tokenVersion: it stops working once used. Users
    // without a password (Google/Apple only) may use it to create one.
    const payload: JwtResetPayload = {
      userId: user.id,
      ver: user.tokenVersion,
      typ: 'reset',
    };
    const token = this.jwtService.sign(payload, {
      expiresIn: `${PASSWORD_RESET_MINUTES}m`,
    });
    const email = passwordResetEmail(
      user.locale,
      user.name,
      passwordResetLink(token),
    );
    try {
      await this.mail.send({ to: user.email, ...email });
    } catch (error) {
      // Same answer as for an unknown email: a failure must not reveal the
      // account. Never log the token or the link.
      this.logger.error(
        `Password reset email not sent: ${error instanceof Error ? error.message : String(error)}`,
      );
    }

    return true;
  }

  /**
   * Sets a new password with an emailed link. Unlike setPassword, it ends
   * every open session (tokenVersion bump), which also spends the link.
   */
  async resetPassword(input: ResetPasswordInput): Promise<boolean> {
    const next = input.newPassword ?? '';
    if (next.length < MIN_PASSWORD_LENGTH) {
      throw new SignInMethodError(
        'passwordTooShort',
        `The password must have at least ${MIN_PASSWORD_LENGTH} characters`,
      );
    }
    if (next.length > MAX_PASSWORD_LENGTH) {
      throw new SignInMethodError(
        'passwordTooLong',
        `The password can have at most ${MAX_PASSWORD_LENGTH} characters`,
      );
    }

    let payload: JwtResetPayload;
    try {
      payload = this.jwtService.verify<JwtResetPayload>(input.token);
    } catch {
      throw resetLinkInvalid();
    }
    if (payload?.typ !== 'reset' || !payload.userId) throw resetLinkInvalid();

    const user = await this.prisma.user.findUnique({
      where: { id: payload.userId },
    });
    if (!user || user.disabledAt || user.tokenVersion !== payload.ver) {
      throw resetLinkInvalid();
    }

    // A new password closes every open session.
    await this.prisma.user.update({
      where: { id: user.id },
      data: {
        passwordHash: hashPassword(next),
        tokenVersion: { increment: 1 },
      },
    });
    return true;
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

function googleLinkedElsewhere(): SignInMethodError {
  return new SignInMethodError(
    'googleLinkedElsewhere',
    'This Google account is already linked to another Finnit account',
  );
}

/** The reset link is unknown, expired, already used or for a disabled user. */
function resetLinkInvalid(): SignInMethodError {
  return new SignInMethodError(
    'resetLinkInvalid',
    'Invalid or expired reset token',
  );
}
