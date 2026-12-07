import { ExecutionContext, ForbiddenException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { mock } from 'jest-mock-extended';
import { ErrorCode } from '../../common/exceptions/graphql-error.exception';
import { FeatureFlagsService } from './feature-flags.service';
import { FeatureGuard } from './feature.guard';

function httpContext(req: object): ExecutionContext {
  return {
    getType: () => 'http',
    getHandler: () => () => undefined,
    getClass: () => class {},
    switchToHttp: () => ({ getRequest: () => req }),
  } as unknown as ExecutionContext;
}

function gqlContext(req: object): ExecutionContext {
  return {
    getType: () => 'graphql',
    getHandler: () => () => undefined,
    getClass: () => class {},
    getArgs: () => [{}, {}, { req }, {}],
    getArgByIndex: (i: number) => [{}, {}, { req }, {}][i],
  } as unknown as ExecutionContext;
}

describe('FeatureGuard', () => {
  const reflector = mock<Reflector>();
  const flags = mock<FeatureFlagsService>();
  const guard = new FeatureGuard(reflector, flags);
  const req = {
    user: { id: 'u1' },
    headers: { 'x-finnit-client': 'ios', 'x-finnit-app-version': '2.5.0' },
  };

  beforeEach(() => {
    jest.resetAllMocks();
    reflector.getAllAndOverride.mockReturnValue('advisor');
  });

  it('lets the request through when the feature is on, passing the client', async () => {
    flags.isEnabled.mockResolvedValue(true);
    await expect(guard.canActivate(httpContext(req))).resolves.toBe(true);
    expect(flags.isEnabled).toHaveBeenCalledWith('advisor', 'u1', {
      platform: 'ios',
      appVersion: '2.5.0',
    });
  });

  it('REST: 403 feature_disabled when off', async () => {
    flags.isEnabled.mockResolvedValue(false);
    const error = await guard
      .canActivate(httpContext(req))
      .catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ForbiddenException);
    expect((error as ForbiddenException).getResponse()).toMatchObject({
      error: 'feature_disabled',
    });
  });

  it('GraphQL: FEATURE_DISABLED when off', async () => {
    flags.isEnabled.mockResolvedValue(false);
    await expect(guard.canActivate(gqlContext(req))).rejects.toMatchObject({
      extensions: { code: ErrorCode.FEATURE_DISABLED, feature: 'advisor' },
    });
  });

  it('fails closed without @RequireFeature', async () => {
    reflector.getAllAndOverride.mockReturnValue(undefined);
    await expect(guard.canActivate(httpContext(req))).rejects.toBeInstanceOf(
      ForbiddenException,
    );
    expect(flags.isEnabled).not.toHaveBeenCalled();
  });
});
