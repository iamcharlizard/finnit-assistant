import {
  ExecutionContext,
  HttpException,
  HttpStatus,
  Injectable,
} from '@nestjs/common';
import { ThrottlerGuard } from '@nestjs/throttler';
import type { ApiKeyRequest } from './api-key.guard';
import { clientIp } from '../throttling/client-ip';

const MINUTE = 60_000;

/** Name of the developer API's throttler (use it in @Throttle). */
export const API_KEY_THROTTLER = 'apiKey';
/** Calls per minute per key, unless a route says otherwise. */
export const API_KEY_DEFAULT_LIMIT = 60;

/** Shorthand for @Throttle({ apiKey: { limit, ttl: 1 min } }). */
export function apiKeyLimit(limit: number) {
  return { [API_KEY_THROTTLER]: { limit, ttl: MINUTE } };
}

/**
 * Rate limit for the developer REST API, per API key (runs after
 * ApiKeyGuard). It uses only its own throttler, not the GraphQL ones
 * (`ip`, `account` in throttling.ts). Over the limit: 429
 * `{ error: 'rate_limited', message }` with Retry-After.
 */
@Injectable()
export class ApiKeyThrottlerGuard extends ThrottlerGuard {
  private ownThrottlers = false;

  async onModuleInit(): Promise<void> {
    await super.onModuleInit();
    this.useOwnThrottlers();
  }

  private useOwnThrottlers() {
    this.throttlers = [
      { name: API_KEY_THROTTLER, ttl: MINUTE, limit: API_KEY_DEFAULT_LIMIT },
    ];
    this.ownThrottlers = true;
  }

  async canActivate(context: ExecutionContext): Promise<boolean> {
    if (!this.ownThrottlers) {
      await super.onModuleInit();
      this.useOwnThrottlers();
    }
    return super.canActivate(context);
  }

  protected getTracker(req: Record<string, any>): Promise<string> {
    const key = (req as ApiKeyRequest).apiKey;
    return Promise.resolve(key ? `key:${key.id}` : `ip:${clientIp(req)}`);
  }

  protected throwThrottlingException(): Promise<void> {
    throw new HttpException(
      {
        error: 'rate_limited',
        message: 'Too many requests with this API key: wait a minute',
      },
      HttpStatus.TOO_MANY_REQUESTS,
    );
  }
}
