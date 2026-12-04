import { ServiceUnavailableException } from '@nestjs/common';
import { HealthController, deployedCommit } from './health.controller';
import type { PrismaService } from '../services/prisma.service';

describe('HealthController', () => {
  const original = process.env.GIT_SHA;
  afterEach(() => {
    if (original === undefined) delete process.env.GIT_SHA;
    else process.env.GIT_SHA = original;
  });

  const controller = (query: jest.Mock) =>
    new HealthController({ $queryRaw: query } as unknown as PrismaService);

  it('reports ok and the deployed commit', async () => {
    process.env.GIT_SHA = 'abc123';
    await expect(
      controller(jest.fn().mockResolvedValue([1])).check(),
    ).resolves.toEqual({
      status: 'ok',
      commit: 'abc123',
    });
  });

  it('answers 503 when the database is unreachable', async () => {
    await expect(
      controller(jest.fn().mockRejectedValue(new Error('down'))).check(),
    ).rejects.toBeInstanceOf(ServiceUnavailableException);
  });

  it('reports unknown when the image was built without a commit', () => {
    expect(deployedCommit({})).toBe('unknown');
    expect(deployedCommit({ GIT_SHA: '  ' })).toBe('unknown');
    expect(deployedCommit({ GIT_SHA: 'def456' })).toBe('def456');
  });
});
