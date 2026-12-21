import { Test, TestingModule } from '@nestjs/testing';
import { JwtService } from '@nestjs/jwt';
import { mockDeep, DeepMockProxy } from 'jest-mock-extended';
import { UserRole, type User as UserRow } from '@finnit/database';
import {
  APPLE_NOT_LINKED_MESSAGE,
  AuthService,
  NO_ACCESS_MESSAGE,
  isSessionValid,
} from './auth.service';
import { AppleIdTokenVerifier } from './apple-id-token.verifier';
import {
  GoogleIdentity,
  GoogleIdTokenVerifier,
  InvalidGoogleTokenError,
} from './google-id-token.verifier';
import { PrismaService } from '../../services/prisma.service';
import { SessionsService } from '../sessions/sessions.service';
import { ConsoleMailService, MailService } from '../mail/mail.service';
import {
  ForbiddenError,
  UnauthorizedError,
  ValidationError,
  NotFoundError,
  SignInMethodError,
  TooManyRequestsError,
} from '../../common/exceptions/graphql-error.exception';
import { hashPassword, verifyPassword } from '../../common/utils/password.util';
import * as bcrypt from 'bcrypt';
import { syncFields } from '../../../test/utils/sync-fields';

// Legacy (pre-PBKDF2) hashes are still checked with bcrypt.
jest.mock('bcrypt');
const mockedBcrypt = bcrypt as jest.Mocked<typeof bcrypt>;

const PASSWORD = 'password123';
const PASSWORD_HASH = hashPassword(PASSWORD);

function userRow(overrides: Partial<UserRow> = {}): UserRow {
  return {
    ...syncFields,
    id: 'user-1',
    name: 'Test User',
    email: 'test@example.com',
    passwordHash: PASSWORD_HASH,
    role: UserRole.user,
    isMaster: false,
    googleSubject: null,
    appleSubject: null,
    deletionRequestedAt: null,
    deleteAfter: null,
    pushCards: true,
    pushPayments: true,
    pushBanks: true,
    pushMovements: true,
    pushSupport: true,
    disabledAt: null,
    lastLoginAt: null,
    tokenVersion: 3,
    googlePictureUrl: null,
    avatarKey: null,
    avatarUpdatedAt: null,
    privacyPinHash: null,
    privacyPinVersion: 0,
    privacyPinFailedAttempts: 0,
    privacyPinLockedUntil: null,
    advisorConsentAt: null,
    advisorDailyMessages: null,
    advisorMonthlyMessages: null,
    savingsTargetPct: null,
    onboardingGuidesSeen: [],
    onboardingGuidesSkipped: [],
    onboardingChecklistHiddenAt: null,
    onboardingWelcomeSeenAt: null,
    locale: 'es',
    invitedById: null,
    createdAt: new Date('2024-01-01'),
    updatedAt: new Date('2024-01-01'),
    ...overrides,
  };
}

/** The `extensions.reason` of a refused sign-in method change. */
function reasonOf(error: unknown): unknown {
  return (error as { extensions?: { reason?: unknown } }).extensions?.reason;
}

const expectedUserModel = (user: UserRow) => ({
  id: user.id,
  name: user.name,
  email: user.email,
  role: user.role,
  isMaster: user.isMaster,
  hasPassword: Boolean(user.passwordHash),
  hasGoogle: Boolean(user.googleSubject),
  hasApple: Boolean(user.appleSubject),
  avatar: null,
  locale: user.locale,
  createdAt: user.createdAt,
  updatedAt: user.updatedAt,
});

describe('AuthService', () => {
  let service: AuthService;
  let prismaService: DeepMockProxy<PrismaService>;
  let jwtService: jest.Mocked<JwtService>;
  let google: { isConfigured: boolean; verify: jest.Mock };
  let apple: { verify: jest.Mock };
  let mail: ConsoleMailService;

  beforeEach(async () => {
    mail = new ConsoleMailService();
    jest.spyOn(mail, 'send');
    prismaService = mockDeep<PrismaService>();
    google = { isConfigured: true, verify: jest.fn() };
    apple = { verify: jest.fn() };

    const mockJwtService = {
      sign: jest.fn(),
      verify: jest.fn(),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        AuthService,
        SessionsService,
        { provide: PrismaService, useValue: prismaService },
        { provide: JwtService, useValue: mockJwtService },
        { provide: GoogleIdTokenVerifier, useValue: google },
        { provide: AppleIdTokenVerifier, useValue: apple },
        { provide: MailService, useValue: mail },
      ],
    }).compile();

    service = module.get<AuthService>(AuthService);
    jwtService = module.get(JwtService);

    jest.clearAllMocks();
    prismaService.userSession.create.mockImplementation(
      (args) => ({ id: 'session-1', ...args.data }) as never,
    );
    jwtService.sign
      .mockReturnValueOnce('access-token')
      .mockReturnValueOnce('refresh-token');
    prismaService.user.update.mockImplementation(
      (args) =>
        Promise.resolve(userRow(args.data as Partial<UserRow>)) as never,
    );
  });

  describe('isSessionValid', () => {
    it('accepts an enabled user whose tokenVersion matches', () => {
      expect(isSessionValid(userRow({ tokenVersion: 2 }), 2)).toBe(true);
    });

    it('treats a token without `ver` as version 0', () => {
      expect(isSessionValid(userRow({ tokenVersion: 0 }), undefined)).toBe(
        true,
      );
      expect(isSessionValid(userRow({ tokenVersion: 1 }), undefined)).toBe(
        false,
      );
    });

    it('rejects a stale version, a disabled user and a missing user', () => {
      expect(isSessionValid(userRow({ tokenVersion: 2 }), 1)).toBe(false);
      expect(
        isSessionValid(userRow({ tokenVersion: 2, disabledAt: new Date() }), 2),
      ).toBe(false);
      expect(isSessionValid(null, 0)).toBe(false);
    });
  });

  describe('signIn', () => {
    const signInInput = { email: 'test@example.com', password: PASSWORD };

    it('signs in with valid credentials and returns the user model', async () => {
      const user = userRow();
      prismaService.user.findFirst.mockResolvedValue(user);

      const result = await service.signIn(signInInput);

      expect(result).toEqual({
        accessToken: 'access-token',
        refreshToken: 'refresh-token',
        user: expectedUserModel(user),
      });
      expect(mockedBcrypt.compare).not.toHaveBeenCalled();
    });

    it('looks the email up case-insensitively (and trimmed)', async () => {
      prismaService.user.findFirst.mockResolvedValue(userRow());

      await service.signIn({
        email: '  Test@Example.COM ',
        password: PASSWORD,
      });

      expect(prismaService.user.findFirst).toHaveBeenCalledWith({
        where: {
          email: { equals: 'Test@Example.COM', mode: 'insensitive' },
        },
      });
    });

    it('records lastLoginAt', async () => {
      prismaService.user.findFirst.mockResolvedValue(userRow());

      await service.signIn(signInInput);

      expect(prismaService.user.update).toHaveBeenCalledWith({
        where: { id: 'user-1' },
        data: { lastLoginAt: expect.any(Date) },
      });
    });

    it('signs typed tokens carrying the user tokenVersion as `ver`', async () => {
      prismaService.user.findFirst.mockResolvedValue(
        userRow({ tokenVersion: 7 }),
      );

      await service.signIn(signInInput);

      const payload = {
        sub: 'user-1',
        email: 'test@example.com',
        ver: 7,
        sid: 'session-1',
      };
      expect(jwtService.sign).toHaveBeenNthCalledWith(
        1,
        { ...payload, typ: 'access' },
        { expiresIn: '15m' },
      );
      expect(jwtService.sign).toHaveBeenNthCalledWith(
        2,
        { ...payload, typ: 'refresh' },
        { expiresIn: '7d' },
      );
    });

    it('rejects an unknown email', async () => {
      prismaService.user.findFirst.mockResolvedValue(null);

      await expect(service.signIn(signInInput)).rejects.toThrow(
        new UnauthorizedError('Invalid credentials'),
      );
      expect(prismaService.user.update).not.toHaveBeenCalled();
    });

    it('rejects a wrong password', async () => {
      prismaService.user.findFirst.mockResolvedValue(userRow());

      await expect(
        service.signIn({ ...signInInput, password: 'wrong-password' }),
      ).rejects.toThrow(new UnauthorizedError('Invalid credentials'));
      expect(prismaService.user.update).not.toHaveBeenCalled();
    });

    it('rejects users without a password (Google only)', async () => {
      prismaService.user.findFirst.mockResolvedValue(
        userRow({ passwordHash: null, googleSubject: 'google-sub' }),
      );

      await expect(service.signIn(signInInput)).rejects.toThrow(
        new UnauthorizedError('Invalid credentials'),
      );
    });

    it('rejects disabled users with the same error', async () => {
      prismaService.user.findFirst.mockResolvedValue(
        userRow({ disabledAt: new Date() }),
      );

      await expect(service.signIn(signInInput)).rejects.toThrow(
        new UnauthorizedError('Invalid credentials'),
      );
      expect(prismaService.user.update).not.toHaveBeenCalled();
    });

    it('accepts legacy bcrypt hashes', async () => {
      prismaService.user.findFirst.mockResolvedValue(
        userRow({ passwordHash: '$2b$10$legacyhash' }),
      );
      (mockedBcrypt.compare as jest.Mock).mockResolvedValue(true);

      await expect(service.signIn(signInInput)).resolves.toMatchObject({
        accessToken: 'access-token',
      });
      expect(mockedBcrypt.compare).toHaveBeenCalledWith(
        PASSWORD,
        '$2b$10$legacyhash',
      );
    });

    it('treats a bcrypt failure as invalid credentials', async () => {
      prismaService.user.findFirst.mockResolvedValue(
        userRow({ passwordHash: '$2b$10$legacyhash' }),
      );
      (mockedBcrypt.compare as jest.Mock).mockRejectedValue(
        new Error('Compare failed'),
      );

      await expect(service.signIn(signInInput)).rejects.toThrow(
        UnauthorizedError,
      );
    });
  });

  describe('signInWithGoogle', () => {
    const input = { idToken: 'google-id-token', nonce: 'nonce-1' };
    const identity: GoogleIdentity = {
      subject: 'google-sub',
      email: 'test@example.com',
      emailVerified: true,
      nonce: 'nonce-1',
    };

    beforeEach(() => {
      google.verify.mockResolvedValue(identity);
    });

    it('signs in a user already linked by Google subject', async () => {
      const user = userRow({ googleSubject: 'google-sub' });
      prismaService.user.findUnique.mockResolvedValue(user);

      const result = await service.signInWithGoogle(input);

      expect(google.verify).toHaveBeenCalledWith('google-id-token');
      expect(prismaService.user.findUnique).toHaveBeenCalledWith({
        where: { googleSubject: 'google-sub' },
      });
      expect(prismaService.user.findFirst).not.toHaveBeenCalled();
      // Only lastLoginAt is written: the account is already linked.
      expect(prismaService.user.update).toHaveBeenCalledTimes(1);
      expect(prismaService.user.update).toHaveBeenCalledWith({
        where: { id: user.id },
        data: { lastLoginAt: expect.any(Date) },
      });
      expect(result.user).toEqual(expectedUserModel(user));
      expect(jwtService.sign).toHaveBeenCalledWith(
        {
          sub: user.id,
          email: user.email,
          ver: user.tokenVersion,
          sid: 'session-1',
          typ: 'access',
        },
        { expiresIn: '15m' },
      );
    });

    it('links the Google account by email on the first sign-in', async () => {
      prismaService.user.findUnique.mockResolvedValue(null);
      prismaService.user.findFirst.mockResolvedValue(userRow());

      const result = await service.signInWithGoogle(input);

      expect(prismaService.user.findFirst).toHaveBeenCalledWith({
        where: {
          email: { equals: 'test@example.com', mode: 'insensitive' },
          googleSubject: null,
        },
      });
      expect(prismaService.user.update).toHaveBeenCalledWith({
        where: { id: 'user-1' },
        data: { googleSubject: 'google-sub', googlePictureUrl: null },
      });
      expect(result.user.hasGoogle).toBe(true);
    });

    it('keeps the Google picture current and shows it as the avatar', async () => {
      const picture = 'https://lh3.googleusercontent.com/a/photo';
      google.verify.mockResolvedValue({ ...identity, picture });
      prismaService.user.findUnique.mockResolvedValue(
        userRow({ googleSubject: 'google-sub' }),
      );

      const result = await service.signInWithGoogle(input);

      expect(prismaService.user.update).toHaveBeenCalledWith({
        where: { id: 'user-1' },
        data: {
          googleSubject: 'google-sub',
          googlePictureUrl: picture,
          avatarUpdatedAt: expect.any(Date),
        },
      });
      expect(result.user.avatar).toMatchObject({
        source: 'google',
        url: picture,
      });
    });

    it('never creates users: unknown people get ForbiddenError', async () => {
      prismaService.user.findUnique.mockResolvedValue(null);
      prismaService.user.findFirst.mockResolvedValue(null);

      await expect(service.signInWithGoogle(input)).rejects.toThrow(
        new ForbiddenError(NO_ACCESS_MESSAGE),
      );
      expect(prismaService.user.create).not.toHaveBeenCalled();
      expect(prismaService.user.update).not.toHaveBeenCalled();
      expect(jwtService.sign).not.toHaveBeenCalled();
    });

    it('rejects disabled users with ForbiddenError', async () => {
      prismaService.user.findUnique.mockResolvedValue(
        userRow({ googleSubject: 'google-sub', disabledAt: new Date() }),
      );

      await expect(service.signInWithGoogle(input)).rejects.toThrow(
        new ForbiddenError(NO_ACCESS_MESSAGE),
      );
      expect(prismaService.user.update).not.toHaveBeenCalled();
    });

    it('rejects a Google email that is not verified', async () => {
      google.verify.mockResolvedValue({ ...identity, emailVerified: false });

      await expect(service.signInWithGoogle(input)).rejects.toThrow(
        UnauthorizedError,
      );
      expect(prismaService.user.findUnique).not.toHaveBeenCalled();
    });

    it('rejects a nonce mismatch', async () => {
      google.verify.mockResolvedValue({ ...identity, nonce: 'other' });

      await expect(service.signInWithGoogle(input)).rejects.toThrow(
        new UnauthorizedError('Invalid Google sign-in'),
      );
      expect(prismaService.user.findUnique).not.toHaveBeenCalled();
    });

    it('rejects a token without nonce when one was expected', async () => {
      google.verify.mockResolvedValue({ ...identity, nonce: undefined });

      await expect(service.signInWithGoogle(input)).rejects.toThrow(
        UnauthorizedError,
      );
    });

    it('does not check the nonce when the client sent none', async () => {
      google.verify.mockResolvedValue({ ...identity, nonce: undefined });
      prismaService.user.findUnique.mockResolvedValue(
        userRow({ googleSubject: 'google-sub' }),
      );

      await expect(
        service.signInWithGoogle({ idToken: 'google-id-token' }),
      ).resolves.toMatchObject({ accessToken: 'access-token' });
    });

    it('maps an invalid Google token to UnauthorizedError', async () => {
      google.verify.mockRejectedValue(new InvalidGoogleTokenError('expired'));

      await expect(service.signInWithGoogle(input)).rejects.toThrow(
        new UnauthorizedError('Invalid Google sign-in'),
      );
    });

    it('lets unexpected verifier errors through', async () => {
      google.verify.mockRejectedValue(new Error('network down'));

      await expect(service.signInWithGoogle(input)).rejects.toThrow(
        'network down',
      );
    });

    it('is unavailable when Google is not configured', async () => {
      google.isConfigured = false;

      await expect(service.signInWithGoogle(input)).rejects.toThrow(
        ForbiddenError,
      );
      expect(google.verify).not.toHaveBeenCalled();
    });
  });

  describe('signInWithApple', () => {
    const input = { identityToken: 'apple-token', nonce: 'nonce-1' };
    const identity = {
      subject: 'apple-sub',
      email: 'test@example.com',
      emailVerified: true,
      isPrivateEmail: false,
      nonce: 'nonce-1',
    };

    beforeEach(() => {
      apple.verify.mockResolvedValue(identity);
    });

    it('signs in a user already linked by Apple subject', async () => {
      const user = userRow({ appleSubject: 'apple-sub' });
      prismaService.user.findUnique.mockResolvedValue(user);

      const result = await service.signInWithApple(input);

      expect(prismaService.user.findUnique).toHaveBeenCalledWith({
        where: { appleSubject: 'apple-sub' },
      });
      expect(prismaService.user.findFirst).not.toHaveBeenCalled();
      expect(result.user.hasApple).toBe(true);
    });

    it('links the Apple account by the shared email on first use', async () => {
      prismaService.user.findUnique.mockResolvedValue(null);
      prismaService.user.findFirst.mockResolvedValue(userRow());

      await service.signInWithApple(input);

      expect(prismaService.user.findFirst).toHaveBeenCalledWith({
        where: {
          email: { equals: 'test@example.com', mode: 'insensitive' },
          appleSubject: null,
        },
      });
      expect(prismaService.user.update).toHaveBeenCalledWith({
        where: { id: 'user-1' },
        data: { appleSubject: 'apple-sub' },
      });
    });

    it('never matches a hidden (private relay) email: asks to link it', async () => {
      apple.verify.mockResolvedValue({
        ...identity,
        email: 'abc@privaterelay.appleid.com',
        isPrivateEmail: true,
      });
      prismaService.user.findUnique.mockResolvedValue(null);

      await expect(service.signInWithApple(input)).rejects.toThrow(
        APPLE_NOT_LINKED_MESSAGE,
      );
      expect(prismaService.user.findFirst).not.toHaveBeenCalled();
    });

    it('never creates users: an unknown email gets ForbiddenError', async () => {
      prismaService.user.findUnique.mockResolvedValue(null);
      prismaService.user.findFirst.mockResolvedValue(null);

      await expect(service.signInWithApple(input)).rejects.toThrow(
        NO_ACCESS_MESSAGE,
      );
    });

    it('rejects a nonce mismatch', async () => {
      await expect(
        service.signInWithApple({ ...input, nonce: 'other' }),
      ).rejects.toBeInstanceOf(UnauthorizedError);
    });

    it('treats a null nonce as not given (GraphQL clients may send one)', async () => {
      apple.verify.mockResolvedValue({ ...identity, nonce: undefined });
      prismaService.user.findUnique.mockResolvedValue(
        userRow({ appleSubject: 'apple-sub' }),
      );

      const result = await service.signInWithApple({
        identityToken: 'apple-token',
        nonce: null as unknown as string,
      });

      expect(result.user.hasApple).toBe(true);
    });

    it('cancels a pending account deletion and says so', async () => {
      const user = userRow({
        appleSubject: 'apple-sub',
        deletionRequestedAt: new Date('2026-12-01'),
        deleteAfter: new Date('2026-12-31'),
      });
      prismaService.user.findUnique.mockResolvedValue(user);

      const result = await service.signInWithApple(input);

      expect(prismaService.user.update).toHaveBeenCalledWith({
        where: { id: user.id },
        data: {
          lastLoginAt: expect.any(Date),
          deletionRequestedAt: null,
          deleteAfter: null,
        },
      });
      expect(result.accountDeletionCancelled).toBe(true);
    });
  });

  describe('linkApple / unlinkApple', () => {
    beforeEach(() => {
      apple.verify.mockResolvedValue({
        subject: 'apple-sub',
        emailVerified: false,
        isPrivateEmail: true,
      });
    });

    it('links any Apple account, also with a hidden email', async () => {
      prismaService.user.findUnique.mockResolvedValue(null);

      const result = await service.linkApple('user-1', {
        identityToken: 'apple-token',
      });

      expect(prismaService.user.update).toHaveBeenCalledWith({
        where: { id: 'user-1' },
        data: { appleSubject: 'apple-sub' },
      });
      expect(result.hasApple).toBe(true);
    });

    it('refuses an Apple account linked to someone else', async () => {
      prismaService.user.findUnique.mockResolvedValue(
        userRow({ id: 'user-2', appleSubject: 'apple-sub' }),
      );

      const error = await service
        .linkApple('user-1', { identityToken: 'apple-token' })
        .catch((e: unknown) => e);
      expect(error).toBeInstanceOf(ValidationError);
      expect(reasonOf(error)).toBe('appleLinkedElsewhere');
    });

    it('refuses to unlink the only way to sign in', async () => {
      prismaService.user.findUnique.mockResolvedValue(
        userRow({ passwordHash: null, googleSubject: null, appleSubject: 'a' }),
      );

      const error = await service.unlinkApple('user-1').catch((e) => e);
      expect(error).toBeInstanceOf(ValidationError);
      expect((error as ValidationError).extensions.code).toBe(
        'VALIDATION_ERROR',
      );
      expect(reasonOf(error)).toBe('onlyWay');
      expect(prismaService.user.update).not.toHaveBeenCalled();
    });

    it('unlinks Apple when Google is linked', async () => {
      prismaService.user.findUnique.mockResolvedValue(
        userRow({ passwordHash: null, googleSubject: 'g', appleSubject: 'a' }),
      );

      await service.unlinkApple('user-1');

      expect(prismaService.user.update).toHaveBeenCalledWith({
        where: { id: 'user-1' },
        data: { appleSubject: null },
      });
    });
  });

  describe('setPassword', () => {
    const NEW_PASSWORD = 'a-new-password';

    it('sets a first password without the current one (Google-only user)', async () => {
      prismaService.user.findUnique.mockResolvedValue(
        userRow({ passwordHash: null, googleSubject: 'google-sub' }),
      );

      const result = await service.setPassword('user-1', {
        newPassword: NEW_PASSWORD,
      });

      const data = prismaService.user.update.mock.calls[0][0].data as {
        passwordHash: string;
      };
      // Only the hash is written: no tokenVersion bump, links untouched.
      expect(Object.keys(data)).toEqual(['passwordHash']);
      await expect(
        verifyPassword(NEW_PASSWORD, data.passwordHash),
      ).resolves.toBe(true);
      expect(prismaService.userSession.updateMany).not.toHaveBeenCalled();
      expect(result.hasPassword).toBe(true);
    });

    it('changes the password with the right current one', async () => {
      prismaService.user.findUnique.mockResolvedValue(userRow());

      await service.setPassword('user-1', {
        currentPassword: PASSWORD,
        newPassword: NEW_PASSWORD,
      });

      const data = prismaService.user.update.mock.calls[0][0].data as {
        passwordHash: string;
      };
      expect(Object.keys(data)).toEqual(['passwordHash']);
      await expect(
        verifyPassword(NEW_PASSWORD, data.passwordHash),
      ).resolves.toBe(true);
    });

    it('requires the current password when there is one', async () => {
      prismaService.user.findUnique.mockResolvedValue(userRow());

      const error = await service
        .setPassword('user-1', {
          currentPassword: null,
          newPassword: NEW_PASSWORD,
        })
        .catch((e) => e);

      expect(reasonOf(error)).toBe('currentPasswordRequired');
      expect(prismaService.user.update).not.toHaveBeenCalled();
    });

    it('refuses a wrong current password', async () => {
      prismaService.user.findUnique.mockResolvedValue(userRow());

      const error = await service
        .setPassword('user-1', {
          currentPassword: 'wrong-password',
          newPassword: NEW_PASSWORD,
        })
        .catch((e) => e);

      expect(error).toBeInstanceOf(SignInMethodError);
      expect((error as SignInMethodError).extensions.code).toBe(
        'VALIDATION_ERROR',
      );
      expect(reasonOf(error)).toBe('currentPasswordInvalid');
      expect(prismaService.user.update).not.toHaveBeenCalled();
    });

    it('blocks after 5 wrong current passwords, for 15 minutes', async () => {
      prismaService.user.findUnique.mockResolvedValue(userRow());
      let now = 1_000_000;
      service.now = () => now;
      const attempt = (currentPassword: string) =>
        service
          .setPassword('user-1', { currentPassword, newPassword: NEW_PASSWORD })
          .catch((e) => e);

      for (let i = 0; i < 5; i++) {
        expect(reasonOf(await attempt('wrong-password'))).toBe(
          'currentPasswordInvalid',
        );
      }
      // Even the right one is refused while blocked.
      expect(await attempt(PASSWORD)).toBeInstanceOf(TooManyRequestsError);

      now += 15 * 60 * 1000;
      await expect(
        service.setPassword('user-1', {
          currentPassword: PASSWORD,
          newPassword: NEW_PASSWORD,
        }),
      ).resolves.toBeDefined();
    });

    it.each([
      ['passwordTooShort', 'a'.repeat(9)],
      ['passwordTooLong', 'a'.repeat(129)],
    ])('refuses a new password with %s', async (reason, newPassword) => {
      prismaService.user.findUnique.mockResolvedValue(
        userRow({ passwordHash: null }),
      );

      const error = await service
        .setPassword('user-1', { newPassword })
        .catch((e) => e);

      expect(reasonOf(error)).toBe(reason);
      expect(prismaService.user.update).not.toHaveBeenCalled();
    });

    it('accepts 10 and 128 characters', async () => {
      prismaService.user.findUnique.mockResolvedValue(
        userRow({ passwordHash: null }),
      );

      await service.setPassword('user-1', { newPassword: 'a'.repeat(10) });
      await service.setPassword('user-1', { newPassword: 'a'.repeat(128) });

      expect(prismaService.user.update).toHaveBeenCalledTimes(2);
    });

    it('keeps password sign-in and Google sign-in working together', async () => {
      const user = userRow({ googleSubject: 'google-sub' });
      prismaService.user.findFirst.mockResolvedValue(user);
      await expect(
        service.signIn({ email: user.email, password: PASSWORD }),
      ).resolves.toMatchObject({ accessToken: 'access-token' });
    });
  });

  describe('linkGoogle / unlinkGoogle', () => {
    const identity: GoogleIdentity = {
      subject: 'google-sub',
      email: 'other@gmail.com',
      emailVerified: true,
      picture: 'https://example.com/pic.png',
    };

    beforeEach(() => {
      google.verify.mockResolvedValue(identity);
    });

    it('links a Google account with another email', async () => {
      prismaService.user.findUnique
        .mockResolvedValueOnce(null) // nobody has that subject
        .mockResolvedValueOnce(userRow({ passwordHash: PASSWORD_HASH }));

      const result = await service.linkGoogle('user-1', {
        idToken: 'google-id-token',
      });

      expect(google.verify).toHaveBeenCalledWith('google-id-token');
      expect(prismaService.user.update).toHaveBeenCalledWith({
        where: { id: 'user-1' },
        data: {
          googleSubject: 'google-sub',
          googlePictureUrl: 'https://example.com/pic.png',
          avatarUpdatedAt: expect.any(Date),
        },
      });
      expect(result.hasGoogle).toBe(true);
      expect(result.hasPassword).toBe(true);
    });

    it('keeps an uploaded avatar version', async () => {
      prismaService.user.findUnique
        .mockResolvedValueOnce(null)
        .mockResolvedValueOnce(userRow({ avatarKey: 'users/u/avatar.png' }));

      await service.linkGoogle('user-1', { idToken: 'google-id-token' });

      expect(prismaService.user.update).toHaveBeenCalledWith({
        where: { id: 'user-1' },
        data: {
          googleSubject: 'google-sub',
          googlePictureUrl: 'https://example.com/pic.png',
        },
      });
    });

    it('refuses a Google account linked to someone else', async () => {
      prismaService.user.findUnique.mockResolvedValueOnce(
        userRow({ id: 'user-2', googleSubject: 'google-sub' }),
      );

      const error = await service
        .linkGoogle('user-1', { idToken: 'google-id-token' })
        .catch((e) => e);

      expect(reasonOf(error)).toBe('googleLinkedElsewhere');
      expect(prismaService.user.update).not.toHaveBeenCalled();
    });

    it('maps a concurrent link (unique violation) to googleLinkedElsewhere', async () => {
      prismaService.user.findUnique
        .mockResolvedValueOnce(null)
        .mockResolvedValueOnce(userRow());
      prismaService.user.update.mockRejectedValueOnce(
        Object.assign(new Error('Unique constraint'), { code: 'P2002' }),
      );

      const error = await service
        .linkGoogle('user-1', { idToken: 'google-id-token' })
        .catch((e) => e);

      expect(reasonOf(error)).toBe('googleLinkedElsewhere');
    });

    it('refuses an unverified Google email', async () => {
      google.verify.mockResolvedValue({ ...identity, emailVerified: false });

      const error = await service
        .linkGoogle('user-1', { idToken: 'google-id-token' })
        .catch((e) => e);

      expect(reasonOf(error)).toBe('googleUnverified');
      expect(prismaService.user.update).not.toHaveBeenCalled();
    });

    it('refuses when Google sign-in is not configured', async () => {
      google.isConfigured = false;

      await expect(
        service.linkGoogle('user-1', { idToken: 'google-id-token' }),
      ).rejects.toBeInstanceOf(ForbiddenError);
      expect(google.verify).not.toHaveBeenCalled();
    });

    it('refuses an invalid token or a wrong nonce', async () => {
      google.verify.mockRejectedValueOnce(new InvalidGoogleTokenError('bad'));
      await expect(
        service.linkGoogle('user-1', { idToken: 'bad' }),
      ).rejects.toBeInstanceOf(UnauthorizedError);

      google.verify.mockResolvedValueOnce({ ...identity, nonce: 'n1' });
      await expect(
        service.linkGoogle('user-1', { idToken: 'x', nonce: 'n2' }),
      ).rejects.toBeInstanceOf(UnauthorizedError);
    });

    it('signs in by subject a user whose Google has another email', async () => {
      // user-1 (test@example.com) linked other@gmail.com; another user owns
      // that email without Google: the subject wins.
      const user = userRow({ googleSubject: 'google-sub' });
      prismaService.user.findUnique.mockResolvedValue(user);

      const result = await service.signInWithGoogle({
        idToken: 'google-id-token',
      });

      expect(prismaService.user.findFirst).not.toHaveBeenCalled();
      expect(result.user.id).toBe('user-1');
    });

    it('refuses to unlink the only way to sign in', async () => {
      prismaService.user.findUnique.mockResolvedValue(
        userRow({ passwordHash: null, googleSubject: 'g', appleSubject: null }),
      );

      const error = await service.unlinkGoogle('user-1').catch((e) => e);

      expect(reasonOf(error)).toBe('onlyWay');
      expect(prismaService.user.update).not.toHaveBeenCalled();
    });

    it('unlinks Google and drops its picture', async () => {
      prismaService.user.findUnique.mockResolvedValue(
        userRow({
          passwordHash: null,
          appleSubject: 'a',
          googleSubject: 'g',
          googlePictureUrl: 'https://example.com/pic.png',
        }),
      );

      const result = await service.unlinkGoogle('user-1');

      expect(prismaService.user.update).toHaveBeenCalledWith({
        where: { id: 'user-1' },
        data: {
          googleSubject: null,
          googlePictureUrl: null,
          avatarUpdatedAt: expect.any(Date),
        },
      });
      expect(result.hasGoogle).toBe(false);
      expect(result.avatar).toBeNull();
    });
  });

  describe('refreshToken', () => {
    const refreshTokenInput = { refreshToken: 'valid-refresh-token' };

    it('issues new tokens for a current session', async () => {
      const user = userRow({ tokenVersion: 3 });
      jwtService.verify.mockReturnValue({
        sub: user.id,
        email: user.email,
        ver: 3,
        typ: 'refresh',
      });
      prismaService.user.findUnique.mockResolvedValue(user);

      const result = await service.refreshToken(refreshTokenInput);

      expect(jwtService.verify).toHaveBeenCalledWith('valid-refresh-token');
      expect(prismaService.user.findUnique).toHaveBeenCalledWith({
        where: { id: user.id },
      });
      expect(result).toEqual({
        accessToken: 'access-token',
        refreshToken: 'refresh-token',
        user: expectedUserModel(user),
      });
    });

    it('still accepts legacy refresh tokens without `typ`', async () => {
      jwtService.verify.mockReturnValue({
        sub: 'user-1',
        email: 'test@example.com',
        ver: 3,
      });
      prismaService.user.findUnique.mockResolvedValue(
        userRow({ tokenVersion: 3 }),
      );

      await expect(
        service.refreshToken(refreshTokenInput),
      ).resolves.toMatchObject({ accessToken: 'access-token' });
    });

    it.each([
      ['an access token', { sub: 'user-1', ver: 3, typ: 'access' }],
      ['a reset token', { userId: 'user-1', ver: 3, typ: 'reset' }],
      ['a token without sub', { email: 'test@example.com', ver: 3 }],
    ])('rejects %s without querying the database', async (_case, payload) => {
      jwtService.verify.mockReturnValue(payload);

      await expect(service.refreshToken(refreshTokenInput)).rejects.toThrow(
        new UnauthorizedError('Invalid refresh token'),
      );
      expect(prismaService.user.findUnique).not.toHaveBeenCalled();
      expect(jwtService.sign).not.toHaveBeenCalled();
    });

    it('rejects an invalid refresh token', async () => {
      jwtService.verify.mockImplementation(() => {
        throw new Error('Invalid token');
      });

      await expect(service.refreshToken(refreshTokenInput)).rejects.toThrow(
        UnauthorizedError,
      );
    });

    it('rejects a missing user', async () => {
      jwtService.verify.mockReturnValue({ sub: 'gone', email: 'x', ver: 0 });
      prismaService.user.findUnique.mockResolvedValue(null);

      await expect(service.refreshToken(refreshTokenInput)).rejects.toThrow(
        UnauthorizedError,
      );
    });

    it('rejects a token with a stale version (sessions revoked)', async () => {
      jwtService.verify.mockReturnValue({
        sub: 'user-1',
        email: 'test@example.com',
        ver: 2,
      });
      prismaService.user.findUnique.mockResolvedValue(
        userRow({ tokenVersion: 3 }),
      );

      await expect(service.refreshToken(refreshTokenInput)).rejects.toThrow(
        UnauthorizedError,
      );
      expect(jwtService.sign).not.toHaveBeenCalled();
    });

    it('rejects a disabled user', async () => {
      jwtService.verify.mockReturnValue({
        sub: 'user-1',
        email: 'test@example.com',
        ver: 3,
      });
      prismaService.user.findUnique.mockResolvedValue(
        userRow({ tokenVersion: 3, disabledAt: new Date() }),
      );

      await expect(service.refreshToken(refreshTokenInput)).rejects.toThrow(
        UnauthorizedError,
      );
      expect(jwtService.sign).not.toHaveBeenCalled();
    });
  });

  describe('requestPasswordReset', () => {
    const requestPasswordResetInput = { email: 'test@example.com' };

    it('returns true and signs a reset token when the user exists', async () => {
      jwtService.sign.mockReset().mockReturnValue('reset-token-jwt');
      prismaService.user.findFirst.mockResolvedValue(
        userRow({ tokenVersion: 4 }),
      );

      const result = await service.requestPasswordReset({
        email: ' Test@Example.com ',
      });

      expect(result).toBe(true);
      expect(prismaService.user.findFirst).toHaveBeenCalledWith({
        where: {
          email: { equals: 'Test@Example.com', mode: 'insensitive' },
        },
      });
      expect(jwtService.sign).toHaveBeenCalledWith(
        { userId: 'user-1', ver: 4, typ: 'reset' },
        { expiresIn: '15m' },
      );
      expect(mail.sent).toHaveLength(1);
      const [email] = mail.sent;
      expect(email.to).toBe('test@example.com');
      expect(email.subject).toBe('Restablece tu contraseña de Finnit');
      expect(email.text).toContain(
        'http://localhost:3001/reset-password?token=reset-token-jwt',
      );
      expect(email.html).toContain(
        'http://localhost:3001/reset-password?token=reset-token-jwt',
      );
    });

    it('writes the email in English for English users, with WEB_APP_URL', async () => {
      const previous = process.env.WEB_APP_URL;
      process.env.WEB_APP_URL = 'https://finnit.app/';
      try {
        jwtService.sign.mockReset().mockReturnValue('tok');
        prismaService.user.findFirst.mockResolvedValue(
          userRow({ locale: 'en' }),
        );

        await service.requestPasswordReset(requestPasswordResetInput);

        expect(mail.sent[0].subject).toBe('Reset your Finnit password');
        expect(mail.sent[0].text).toContain(
          'https://finnit.app/reset-password?token=tok',
        );
      } finally {
        if (previous === undefined) delete process.env.WEB_APP_URL;
        else process.env.WEB_APP_URL = previous;
      }
    });

    it('answers true when the email fails, as for an unknown email', async () => {
      jwtService.sign.mockReset().mockReturnValue('tok');
      prismaService.user.findFirst.mockResolvedValue(userRow());
      jest.mocked(mail.send).mockRejectedValueOnce(new Error('HTTP 500'));

      await expect(
        service.requestPasswordReset(requestPasswordResetInput),
      ).resolves.toBe(true);
    });

    it('returns true without a token for a disabled user', async () => {
      prismaService.user.findFirst.mockResolvedValue(
        userRow({ disabledAt: new Date() }),
      );

      await expect(
        service.requestPasswordReset(requestPasswordResetInput),
      ).resolves.toBe(true);
      expect(jwtService.sign).not.toHaveBeenCalled();
      expect(mail.send).not.toHaveBeenCalled();
    });

    it('returns true even if the user does not exist', async () => {
      prismaService.user.findFirst.mockResolvedValue(null);

      const result = await service.requestPasswordReset(
        requestPasswordResetInput,
      );

      expect(result).toBe(true);
      expect(jwtService.sign).not.toHaveBeenCalled();
      expect(mail.send).not.toHaveBeenCalled();
    });
  });

  describe('resetPassword', () => {
    const resetPasswordInput = {
      token: 'valid-reset-token',
      newPassword: 'newpassword123',
    };
    // userRow() is on tokenVersion 3.
    const resetPayload = { userId: 'user-1', ver: 3, typ: 'reset' };

    it('stores a PBKDF2 hash and ends every open session', async () => {
      jwtService.verify.mockReturnValue(resetPayload);
      prismaService.user.findUnique.mockResolvedValue(userRow());

      const result = await service.resetPassword(resetPasswordInput);

      expect(jwtService.verify).toHaveBeenCalledWith('valid-reset-token');
      expect(prismaService.user.update).toHaveBeenCalledWith({
        where: { id: 'user-1' },
        data: {
          passwordHash: expect.stringMatching(/^[0-9a-f]{32}:[0-9a-f]{128}$/),
          tokenVersion: { increment: 1 },
        },
      });
      expect(mockedBcrypt.hash).not.toHaveBeenCalled();
      expect(result).toBe(true);
    });

    it('throws ValidationError if the token is invalid', async () => {
      jwtService.verify.mockImplementation(() => {
        throw new Error('Invalid token');
      });

      await expect(service.resetPassword(resetPasswordInput)).rejects.toThrow(
        ValidationError,
      );
    });

    it('refuses with resetLinkInvalid if the user does not exist', async () => {
      jwtService.verify.mockReturnValue({ ...resetPayload, userId: 'gone' });
      prismaService.user.findUnique.mockResolvedValue(null);

      await expect(
        service.resetPassword(resetPasswordInput),
      ).rejects.toMatchObject({ extensions: { reason: 'resetLinkInvalid' } });
    });

    it.each([
      ['too short', 'x'.repeat(9), 'passwordTooShort'],
      ['too long', 'x'.repeat(129), 'passwordTooLong'],
    ])(
      'refuses a password %s before reading the token',
      async (_case, newPassword, reason) => {
        await expect(
          service.resetPassword({ token: 't', newPassword }),
        ).rejects.toMatchObject({ extensions: { reason } });
        expect(jwtService.verify).not.toHaveBeenCalled();
      },
    );

    it('works for a user without a password (Google only)', async () => {
      jwtService.verify.mockReturnValue(resetPayload);
      prismaService.user.findUnique.mockResolvedValue(
        userRow({ passwordHash: null }),
      );

      await expect(service.resetPassword(resetPasswordInput)).resolves.toBe(
        true,
      );
      expect(prismaService.user.update).toHaveBeenCalled();
    });

    it.each([
      ['an access token', { sub: 'user-1', ver: 3, typ: 'access' }],
      ['a legacy reset token without typ', { userId: 'user-1' }],
      ['a reset token without userId', { ver: 3, typ: 'reset' }],
    ])('rejects %s', async (_case, payload) => {
      jwtService.verify.mockReturnValue(payload);

      await expect(service.resetPassword(resetPasswordInput)).rejects.toThrow(
        ValidationError,
      );
      expect(prismaService.user.findUnique).not.toHaveBeenCalled();
      expect(prismaService.user.update).not.toHaveBeenCalled();
    });

    it.each([
      [
        'the token version is stale (already used)',
        userRow({ tokenVersion: 4 }),
      ],
      ['the user is disabled', userRow({ disabledAt: new Date() })],
    ])('rejects the token when %s', async (_case, user) => {
      jwtService.verify.mockReturnValue(resetPayload);
      prismaService.user.findUnique.mockResolvedValue(user);

      await expect(service.resetPassword(resetPasswordInput)).rejects.toThrow(
        ValidationError,
      );
      expect(prismaService.user.update).not.toHaveBeenCalled();
    });
  });

  describe('validateToken', () => {
    it('returns valid for a current session', async () => {
      jwtService.verify.mockReturnValue({ sub: 'user-1', ver: 3 });
      prismaService.user.findUnique.mockResolvedValue(
        userRow({ tokenVersion: 3 }),
      );

      await expect(service.validateToken('token')).resolves.toEqual({
        valid: true,
      });
    });

    it.each([
      ['a refresh token', { sub: 'user-1', ver: 3, typ: 'refresh' }],
      ['a reset token', { userId: 'user-1', ver: 3, typ: 'reset' }],
    ])('returns invalid for %s', async (_case, payload) => {
      jwtService.verify.mockReturnValue(payload);

      await expect(service.validateToken('token')).resolves.toEqual({
        valid: false,
        message: 'Invalid token',
      });
      expect(prismaService.user.findUnique).not.toHaveBeenCalled();
    });

    it('returns invalid for a token that does not verify', async () => {
      jwtService.verify.mockImplementation(() => {
        throw new Error('Invalid token');
      });

      await expect(service.validateToken('token')).resolves.toEqual({
        valid: false,
        message: 'Invalid token',
      });
    });

    it.each([
      ['a missing user', null],
      ['a stale version', userRow({ tokenVersion: 4 })],
      ['a disabled user', userRow({ tokenVersion: 3, disabledAt: new Date() })],
    ])('returns "Session ended" for %s', async (_case, user) => {
      jwtService.verify.mockReturnValue({ sub: 'user-1', ver: 3 });
      prismaService.user.findUnique.mockResolvedValue(user);

      await expect(service.validateToken('token')).resolves.toEqual({
        valid: false,
        message: 'Session ended',
      });
    });
  });

  describe('getCurrentUser', () => {
    it('returns the user model', async () => {
      const user = userRow();
      prismaService.user.findUnique.mockResolvedValue(user);

      await expect(service.getCurrentUser('user-1')).resolves.toEqual(
        expectedUserModel(user),
      );
    });

    it('throws NotFoundError if the user does not exist', async () => {
      prismaService.user.findUnique.mockResolvedValue(null);

      await expect(service.getCurrentUser('gone')).rejects.toThrow(
        NotFoundError,
      );
    });
  });
});
