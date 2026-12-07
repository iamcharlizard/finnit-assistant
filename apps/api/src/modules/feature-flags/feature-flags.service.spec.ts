import { mockDeep, DeepMockProxy } from 'jest-mock-extended';
import { FeatureFlagMode } from '@finnit/database';
import { PrismaService } from '../../services/prisma.service';
import { ErrorCode } from '../../common/exceptions/graphql-error.exception';
import { isAtLeastVersion } from './app-version';
import { FeatureFlagsService } from './feature-flags.service';

interface Row {
  mode: FeatureFlagMode;
  platforms?: string[];
  minAppVersion?: string | null;
  users?: string[];
}

describe('isAtLeastVersion', () => {
  it.each([
    ['2.4.1', '2.4.0', true],
    ['2.4.0', '2.4', true],
    ['2.10.0', '2.9.9', true],
    ['2.3.9', '2.4.0', false],
    ['3', '2.9', true],
    ['2.4.1-beta.2', '2.4.1', true],
    ['banana', '1.0.0', false],
  ])('%s >= %s is %s', (version, min, expected) => {
    expect(isAtLeastVersion(version, min)).toBe(expected);
  });
});

describe('FeatureFlagsService', () => {
  let prisma: DeepMockProxy<PrismaService>;
  let service: FeatureFlagsService;

  const flag = (row: Row | null) =>
    prisma.featureFlag.findMany.mockResolvedValue(
      (row
        ? [
            {
              key: 'advisor',
              mode: row.mode,
              platforms: row.platforms ?? [],
              minAppVersion: row.minAppVersion ?? null,
              users: (row.users ?? []).map((userId) => ({ userId })),
            },
          ]
        : []) as never,
    );

  beforeEach(() => {
    prisma = mockDeep<PrismaService>();
    service = new FeatureFlagsService(prisma);
  });

  const web = { platform: 'web' as const };

  it('is off without a row and in the off mode', async () => {
    flag(null);
    await expect(service.isEnabled('advisor', 'u1', web)).resolves.toBe(false);
    service.invalidate();
    flag({ mode: FeatureFlagMode.off, users: ['u1'] });
    await expect(service.isEnabled('advisor', 'u1', web)).resolves.toBe(false);
  });

  it('users mode: only the listed users', async () => {
    flag({ mode: FeatureFlagMode.users, users: ['u1'] });
    await expect(service.isEnabled('advisor', 'u1', web)).resolves.toBe(true);
    await expect(service.isEnabled('advisor', 'u2', web)).resolves.toBe(false);
    await expect(service.enabledFor('u1', web)).resolves.toEqual(['advisor']);
    await expect(service.enabledFor('u2', web)).resolves.toEqual([]);
  });

  it('everyone mode, filtered by platform; an unknown client passes only without platforms', async () => {
    flag({ mode: FeatureFlagMode.everyone });
    await expect(
      service.isEnabled('advisor', 'u1', { platform: 'unknown' }),
    ).resolves.toBe(true);
    service.invalidate();
    flag({ mode: FeatureFlagMode.everyone, platforms: ['web'] });
    await expect(service.isEnabled('advisor', 'u1', web)).resolves.toBe(true);
    await expect(
      service.isEnabled('advisor', 'u1', { platform: 'ios', appVersion: '9' }),
    ).resolves.toBe(false);
    await expect(
      service.isEnabled('advisor', 'u1', { platform: 'unknown' }),
    ).resolves.toBe(false);
  });

  it('minimum app version applies to phones only', async () => {
    flag({ mode: FeatureFlagMode.everyone, minAppVersion: '2.4.0' });
    const on = (platform: 'ios' | 'android' | 'web', appVersion?: string) =>
      service.isEnabled('advisor', 'u1', { platform, appVersion });
    await expect(on('ios', '2.4.0')).resolves.toBe(true);
    await expect(on('android', '2.3.9')).resolves.toBe(false);
    await expect(on('ios')).resolves.toBe(false);
    await expect(on('web')).resolves.toBe(true);
  });

  it('keeps rows in memory until invalidated', async () => {
    flag({ mode: FeatureFlagMode.everyone });
    await service.isEnabled('advisor', 'u1', web);
    await service.isEnabled('advisor', 'u2', web);
    expect(prisma.featureFlag.findMany).toHaveBeenCalledTimes(1);
    service.invalidate();
    await service.isEnabled('advisor', 'u1', web);
    expect(prisma.featureFlag.findMany).toHaveBeenCalledTimes(2);
  });

  it('creates missing catalog rows turned off, never overwriting', async () => {
    prisma.featureFlag.createMany.mockResolvedValue({ count: 1 });
    await service.onApplicationBootstrap();
    expect(prisma.featureFlag.createMany).toHaveBeenCalledWith({
      data: [{ key: 'advisor', mode: FeatureFlagMode.off }],
      skipDuplicates: true,
    });
  });

  it('rejects unknown keys, platforms and malformed versions', async () => {
    const update = (key: string, platforms: string[], minAppVersion?: string) =>
      service.update(
        key,
        { mode: FeatureFlagMode.everyone, platforms, minAppVersion },
        'admin',
      );
    const code = (promise: Promise<unknown>) =>
      promise.catch((e: { extensions: { code: string } }) => e.extensions.code);
    await expect(code(update('nope', []))).resolves.toBe(
      ErrorCode.VALIDATION_ERROR,
    );
    await expect(code(update('advisor', ['windows']))).resolves.toBe(
      ErrorCode.VALIDATION_ERROR,
    );
    await expect(code(update('advisor', [], '2.x'))).resolves.toBe(
      ErrorCode.VALIDATION_ERROR,
    );
    expect(prisma.featureFlag.upsert).not.toHaveBeenCalled();
  });

  it('saves a valid update and drops the cache', async () => {
    flag({ mode: FeatureFlagMode.off });
    await service.isEnabled('advisor', 'u1', web);
    prisma.featureFlag.upsert.mockResolvedValue({
      key: 'advisor',
      mode: FeatureFlagMode.everyone,
      platforms: ['ios'],
      minAppVersion: '2.4',
      updatedAt: new Date(),
      users: [],
    } as never);
    const saved = await service.update(
      'advisor',
      {
        mode: FeatureFlagMode.everyone,
        platforms: ['ios', 'ios'],
        minAppVersion: ' 2.4 ',
      },
      'admin',
    );
    expect(saved.description).toBe('AI financial advisor chat');
    expect(prisma.featureFlag.upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        update: {
          mode: FeatureFlagMode.everyone,
          platforms: ['ios'],
          minAppVersion: '2.4',
          updatedById: 'admin',
        },
      }),
    );
    await service.isEnabled('advisor', 'u1', web);
    expect(prisma.featureFlag.findMany).toHaveBeenCalledTimes(2);
  });

  it('refuses users that do not exist', async () => {
    prisma.user.findMany.mockResolvedValue([{ id: 'u1' }] as never);
    await expect(
      service.setUsers('advisor', ['u1', 'ghost'], 'admin'),
    ).rejects.toMatchObject({ extensions: { code: ErrorCode.NOT_FOUND } });
  });
});
