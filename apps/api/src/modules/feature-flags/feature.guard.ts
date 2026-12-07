import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
  SetMetadata,
  UnauthorizedException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { GqlExecutionContext } from '@nestjs/graphql';
import { FeatureDisabledError } from '../../common/exceptions/graphql-error.exception';
import { sessionClientOf } from '../sessions/session-client';
import type { FeatureFlagKey } from './feature-flags.catalog';
import { FeatureClient, FeatureFlagsService } from './feature-flags.service';

export const REQUIRED_FEATURE = 'finnit:requiredFeature';
/** REST error code when the feature is off (`403 { error, message }`). */
export const FEATURE_DISABLED = 'feature_disabled';

/** The feature flag a resolver or controller needs. Read by FeatureGuard. */
export const RequireFeature = (key: FeatureFlagKey) =>
  SetMetadata(REQUIRED_FEATURE, key);

interface FeatureRequest {
  user?: { id: string };
  headers?: Record<string, string | string[] | undefined>;
}

/** The client a request describes with its headers (x-finnit-client, x-finnit-app-version). */
export function featureClientOf(
  req: FeatureRequest | undefined,
): FeatureClient {
  const client = sessionClientOf(req);
  return { platform: client.client, appVersion: client.appVersion };
}

/**
 * Runs after JwtAuthGuard / JwtHttpAuthGuard: the route's feature
 * (@RequireFeature) must be on for this user and client. GraphQL answers
 * FEATURE_DISABLED; REST `403 { error: 'feature_disabled' }`. A route
 * without @RequireFeature is refused (fail closed). The platform and app
 * version come from client-controlled headers: they target a rollout, they
 * don't protect anything (only the flag's `off` / `users` mode does; see
 * FeatureFlagsService).
 */
@Injectable()
export class FeatureGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly flags: FeatureFlagsService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const key = this.reflector.getAllAndOverride<string | undefined>(
      REQUIRED_FEATURE,
      [context.getHandler(), context.getClass()],
    );
    const isGraphql = context.getType<string>() === 'graphql';
    const req: FeatureRequest | undefined = isGraphql
      ? GqlExecutionContext.create(context).getContext<{
          req?: FeatureRequest;
        }>().req
      : context.switchToHttp().getRequest<FeatureRequest>();
    const userId = req?.user?.id;
    if (!userId) {
      // Misordered guards: the JWT guard must run first.
      throw new UnauthorizedException();
    }
    const enabled = key
      ? await this.flags.isEnabled(key, userId, featureClientOf(req))
      : false;
    if (enabled) return true;
    const name = key ?? 'unknown';
    if (isGraphql) throw new FeatureDisabledError(name);
    throw new ForbiddenException({
      error: FEATURE_DISABLED,
      message: `The feature "${name}" is not available`,
    });
  }
}
