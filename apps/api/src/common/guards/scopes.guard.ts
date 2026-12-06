import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
  SetMetadata,
  UnauthorizedException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { ApiKeyScope } from '../../modules/api-keys/scopes';
import { INVALID_API_KEY, type ApiKeyRequest } from './api-key.guard';

export const REQUIRED_SCOPES = 'finnit:requiredScopes';
export const INSUFFICIENT_SCOPE = 'insufficient_scope';

/** The API key scopes a route needs (all of them). Read by ScopesGuard. */
export const RequireScopes = (...scopes: ApiKeyScope[]) =>
  SetMetadata(REQUIRED_SCOPES, scopes);

/**
 * Runs after ApiKeyGuard: the key must have every scope the route requires,
 * else 403 `{ error: 'insufficient_scope', required }`. A route without
 * @RequireScopes is refused too (fail closed).
 */
@Injectable()
export class ScopesGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const required = this.reflector.getAllAndOverride<
      ApiKeyScope[] | undefined
    >(REQUIRED_SCOPES, [context.getHandler(), context.getClass()]);
    const req = context.switchToHttp().getRequest<ApiKeyRequest>();
    if (!req.apiKey) {
      throw new UnauthorizedException({
        error: INVALID_API_KEY,
        message: 'Missing API key',
      });
    }
    if (!required || required.length === 0) {
      throw new ForbiddenException({
        error: INSUFFICIENT_SCOPE,
        required: [],
        message: 'This route declares no scope',
      });
    }
    const granted = new Set(req.apiKey.scopes);
    if (!required.every((scope) => granted.has(scope))) {
      throw new ForbiddenException({
        error: INSUFFICIENT_SCOPE,
        required,
        message: `This API key needs the scope${required.length > 1 ? 's' : ''} ${required.join(', ')}`,
      });
    }
    return true;
  }
}
