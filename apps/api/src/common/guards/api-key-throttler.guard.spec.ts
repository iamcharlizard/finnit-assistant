import { HttpException, HttpStatus } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { ThrottlerStorage } from '@nestjs/throttler';
import { THROTTLER_OPTIONS } from '../throttling/throttling';
import {
  API_KEY_DEFAULT_LIMIT,
  API_KEY_THROTTLER,
  ApiKeyThrottlerGuard,
} from './api-key-throttler.guard';

// Reaches the guard's protected members.
type Internals = {
  throttlers: { name: string; limit: number }[];
  getTracker(req: Record<string, unknown>): Promise<string>;
  throwThrottlingException(): Promise<void>;
};

describe('ApiKeyThrottlerGuard', () => {
  const guard = new ApiKeyThrottlerGuard(
    THROTTLER_OPTIONS,
    {} as ThrottlerStorage,
    new Reflector(),
  );
  const internals = guard as unknown as Internals;

  beforeAll(() => guard.onModuleInit());

  it('uses only its own per-key throttler, not the GraphQL ones', () => {
    expect(internals.throttlers).toEqual([
      expect.objectContaining({
        name: API_KEY_THROTTLER,
        limit: API_KEY_DEFAULT_LIMIT,
      }),
    ]);
  });

  it('tracks by API key id', async () => {
    await expect(
      internals.getTracker({ apiKey: { id: 'k1' }, headers: {} }),
    ).resolves.toBe('key:k1');
  });

  it('answers 429 rate_limited', () => {
    try {
      void internals.throwThrottlingException();
      throw new Error('expected an error');
    } catch (error) {
      expect(error).toBeInstanceOf(HttpException);
      expect((error as HttpException).getStatus()).toBe(
        HttpStatus.TOO_MANY_REQUESTS,
      );
      expect((error as HttpException).getResponse()).toMatchObject({
        error: 'rate_limited',
      });
    }
  });
});
