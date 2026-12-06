import { mockDeep, type DeepMockProxy } from 'jest-mock-extended';
import type { ApiKey, User as UserRow } from '@finnit/database';
import { PrismaService } from '../../services/prisma.service';
import {
  NotFoundError,
  ValidationError,
} from '../../common/exceptions/graphql-error.exception';
import {
  apiKeyLabel,
  ApiKeysService,
  hashApiKey,
  MAX_ACTIVE_API_KEYS,
} from './api-keys.service';

const NOW = new Date('2026-12-06T18:00:00Z');
const DAY = 24 * 60 * 60 * 1000;
const SECRET = 'fk_test_' + 'a'.repeat(32);

const keyRow = (overrides: Partial<ApiKey> = {}): ApiKey => ({
  id: 'k1',
  userId: 'u1',
  name: 'Script',
  prefix: SECRET.slice(0, 12),
  keyHash: hashApiKey(SECRET),
  scopes: ['me:read'],
  expiresAt: null,
  lastUsedAt: null,
  revokedAt: null,
  createdAt: NOW,
  ...overrides,
});

const user = (overrides: Partial<UserRow> = {}) =>
  ({
    id: 'u1',
    email: 'ana@example.com',
    disabledAt: null,
    deletionRequestedAt: null,
    ...overrides,
  }) as UserRow;

describe('ApiKeysService', () => {
  let prisma: DeepMockProxy<PrismaService>;
  let service: ApiKeysService;

  beforeEach(() => {
    prisma = mockDeep<PrismaService>();
    service = new ApiKeysService(prisma);
    prisma.apiKey.count.mockResolvedValue(0);
    prisma.apiKey.create.mockImplementation(
      (args) =>
        Promise.resolve({
          ...keyRow(),
          ...(args.data as Partial<ApiKey>),
          id: 'new',
        }) as never,
    );
  });

  describe('apiKeyLabel', () => {
    it('is fk_live_ only in production', () => {
      expect(apiKeyLabel('production')).toBe('fk_live_');
      expect(apiKeyLabel('development')).toBe('fk_test_');
      expect(apiKeyLabel(undefined)).toBe('fk_test_');
    });
  });

  describe('create', () => {
    it('returns the secret once and stores only its hash and prefix', async () => {
      const { key, secret } = await service.create(
        'u1',
        { name: ' Mi script ', scopes: ['push:test', 'me:read'] },
        NOW,
      );
      expect(secret).toMatch(/^fk_test_[0-9A-Za-z]{32}$/);
      const data = prisma.apiKey.create.mock.calls[0][0].data as ApiKey;
      expect(data.keyHash).toBe(hashApiKey(secret));
      expect(data.keyHash).toMatch(/^[0-9a-f]{64}$/);
      expect(data.prefix).toBe(secret.slice(0, 12));
      expect(data.name).toBe('Mi script');
      expect(data.scopes).toEqual(['me:read', 'push:test']);
      expect(data.expiresAt).toBeNull();
      expect(JSON.stringify(data)).not.toContain(secret);
      expect(key).not.toHaveProperty('keyHash');
      expect(key.prefix).toBe(secret.slice(0, 12));
    });

    it('makes a different secret each time', async () => {
      const a = await service.create('u1', { name: 'a', scopes: ['me:read'] });
      const b = await service.create('u1', { name: 'b', scopes: ['me:read'] });
      expect(a.secret).not.toBe(b.secret);
    });

    it('sets the expiry from the days given', async () => {
      await service.create(
        'u1',
        { name: 'x', scopes: ['me:read'], expiresInDays: 90 },
        NOW,
      );
      expect(prisma.apiKey.create.mock.calls[0][0].data.expiresAt).toEqual(
        new Date(NOW.getTime() + 90 * DAY),
      );
    });

    it.each([
      [{ name: '  ', scopes: ['me:read'] }],
      [{ name: 'x'.repeat(61), scopes: ['me:read'] }],
      [{ name: 'x', scopes: [] }],
      [{ name: 'x', scopes: ['admin'] }],
      [{ name: 'x', scopes: ['me:read'], expiresInDays: 7 }],
    ])('refuses invalid input %j', async (input) => {
      await expect(service.create('u1', input)).rejects.toBeInstanceOf(
        ValidationError,
      );
      expect(prisma.apiKey.create).not.toHaveBeenCalled();
    });

    it(`refuses more than ${MAX_ACTIVE_API_KEYS} active keys`, async () => {
      prisma.apiKey.count.mockResolvedValue(MAX_ACTIVE_API_KEYS);
      await expect(
        service.create('u1', { name: 'x', scopes: ['me:read'] }, NOW),
      ).rejects.toBeInstanceOf(ValidationError);
      expect(prisma.apiKey.count).toHaveBeenCalledWith({
        where: {
          userId: 'u1',
          revokedAt: null,
          OR: [{ expiresAt: null }, { expiresAt: { gt: NOW } }],
        },
      });
      expect(prisma.apiKey.create).not.toHaveBeenCalled();
    });
  });

  it('lists the keys not revoked, newest first, without hashes', async () => {
    prisma.apiKey.findMany.mockResolvedValue([keyRow()]);
    const [key] = await service.list('u1');
    expect(prisma.apiKey.findMany).toHaveBeenCalledWith({
      where: { userId: 'u1', revokedAt: null },
      orderBy: { createdAt: 'desc' },
    });
    expect(key).not.toHaveProperty('keyHash');
  });

  describe('revoke', () => {
    it('revokes one of the user’s keys', async () => {
      prisma.apiKey.findFirst.mockResolvedValue({
        id: 'k1',
        revokedAt: null,
      } as never);
      await expect(service.revoke('u1', 'k1', NOW)).resolves.toBe(true);
      expect(prisma.apiKey.findFirst).toHaveBeenCalledWith(
        expect.objectContaining({ where: { id: 'k1', userId: 'u1' } }),
      );
      expect(prisma.apiKey.update).toHaveBeenCalledWith({
        where: { id: 'k1' },
        data: { revokedAt: NOW },
      });
    });

    it('404s another user’s key', async () => {
      prisma.apiKey.findFirst.mockResolvedValue(null);
      await expect(service.revoke('u2', 'k1')).rejects.toBeInstanceOf(
        NotFoundError,
      );
      expect(prisma.apiKey.update).not.toHaveBeenCalled();
    });
  });

  describe('authenticate', () => {
    const found = (key: Partial<ApiKey> = {}, owner = user()) =>
      prisma.apiKey.findUnique.mockResolvedValue({
        ...keyRow(key),
        user: owner,
      } as never);

    it('finds the key by the secret’s hash', async () => {
      found();
      const auth = await service.authenticate(SECRET, NOW);
      expect(prisma.apiKey.findUnique).toHaveBeenCalledWith({
        where: { keyHash: hashApiKey(SECRET) },
        include: { user: true },
      });
      expect(auth?.user.id).toBe('u1');
      expect(auth?.key.id).toBe('k1');
      expect(auth?.key).not.toHaveProperty('keyHash');
    });

    it('ignores what does not look like a key, without querying', async () => {
      await expect(service.authenticate('eyJhbGciOi.jwt')).resolves.toBeNull();
      expect(prisma.apiKey.findUnique).not.toHaveBeenCalled();
    });

    it('returns null for an unknown key', async () => {
      prisma.apiKey.findUnique.mockResolvedValue(null);
      await expect(service.authenticate(SECRET)).resolves.toBeNull();
    });

    it.each([
      ['revoked', { revokedAt: new Date(NOW.getTime() - 1000) }, user()],
      ['expired', { expiresAt: NOW }, user()],
      ['of a disabled user', {}, user({ disabledAt: NOW })],
      [
        'of a user deleting the account',
        {},
        user({ deletionRequestedAt: NOW }),
      ],
    ])('refuses a key %s', async (_label, key, owner) => {
      found(key, owner);
      await expect(service.authenticate(SECRET, NOW)).resolves.toBeNull();
      expect(prisma.apiKey.update).not.toHaveBeenCalled();
    });

    it('accepts a key that expires later', async () => {
      found({ expiresAt: new Date(NOW.getTime() + DAY) });
      await expect(service.authenticate(SECRET, NOW)).resolves.not.toBeNull();
    });

    it('updates lastUsedAt at most once a minute', async () => {
      found({ lastUsedAt: new Date(NOW.getTime() - 30_000) });
      await service.authenticate(SECRET, NOW);
      expect(prisma.apiKey.update).not.toHaveBeenCalled();

      found({ lastUsedAt: new Date(NOW.getTime() - 61_000) });
      const auth = await service.authenticate(SECRET, NOW);
      expect(prisma.apiKey.update).toHaveBeenCalledWith({
        where: { id: 'k1' },
        data: { lastUsedAt: NOW },
      });
      expect(auth?.key.lastUsedAt).toEqual(NOW);
    });

    it('still authenticates when lastUsedAt can’t be written', async () => {
      found();
      prisma.apiKey.update.mockRejectedValue(new Error('db down'));
      await expect(service.authenticate(SECRET, NOW)).resolves.not.toBeNull();
    });
  });
});
