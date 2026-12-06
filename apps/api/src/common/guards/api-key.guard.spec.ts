import {
  ExecutionContext,
  ForbiddenException,
  UnauthorizedException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { User as UserRow } from '@finnit/database';
import type {
  ApiKeyRecord,
  ApiKeysService,
} from '../../modules/api-keys/api-keys.service';
import { ApiKeyGuard, type ApiKeyRequest } from './api-key.guard';
import { RequireScopes, ScopesGuard } from './scopes.guard';

const SECRET = 'fk_test_' + 'a'.repeat(32);
const key = (scopes: string[]): ApiKeyRecord => ({
  id: 'k1',
  userId: 'u1',
  name: 'Script',
  prefix: SECRET.slice(0, 12),
  scopes,
  expiresAt: null,
  lastUsedAt: null,
  revokedAt: null,
  createdAt: new Date(),
});

function contextFor(
  req: ApiKeyRequest,
  handler: () => void = () => undefined,
  cls: new () => unknown = class {},
): ExecutionContext {
  return {
    switchToHttp: () => ({ getRequest: () => req }),
    getHandler: () => handler,
    getClass: () => cls,
  } as unknown as ExecutionContext;
}

async function errorOf(run: () => unknown): Promise<unknown> {
  try {
    await run();
  } catch (error) {
    return error;
  }
  throw new Error('expected an error');
}

describe('ApiKeyGuard', () => {
  let keys: { authenticate: jest.Mock };
  let guard: ApiKeyGuard;

  beforeEach(() => {
    keys = { authenticate: jest.fn() };
    guard = new ApiKeyGuard(keys as unknown as ApiKeysService);
  });

  it('puts the key and its user on the request', async () => {
    const user = { id: 'u1' } as UserRow;
    keys.authenticate.mockResolvedValue({ key: key(['me:read']), user });
    const req: ApiKeyRequest = {
      headers: { authorization: `Bearer ${SECRET}` },
    };
    await expect(guard.canActivate(contextFor(req))).resolves.toBe(true);
    expect(keys.authenticate).toHaveBeenCalledWith(SECRET);
    expect(req.user).toBe(user);
    expect(req.apiKey?.id).toBe('k1');
  });

  it('401s without an Authorization header', async () => {
    const error = await errorOf(() =>
      guard.canActivate(contextFor({ headers: {} })),
    );
    expect(error).toBeInstanceOf(UnauthorizedException);
    expect((error as UnauthorizedException).getResponse()).toMatchObject({
      error: 'invalid_api_key',
    });
    expect(keys.authenticate).not.toHaveBeenCalled();
  });

  it('401s a key that is invalid, expired or revoked', async () => {
    // authenticate() returns null for all of them (tested in the service).
    keys.authenticate.mockResolvedValue(null);
    const error = await errorOf(() =>
      guard.canActivate(
        contextFor({ headers: { authorization: `Bearer ${SECRET}` } }),
      ),
    );
    expect(error).toBeInstanceOf(UnauthorizedException);
    expect((error as UnauthorizedException).getResponse()).toEqual({
      error: 'invalid_api_key',
      message: 'The API key is invalid, expired or revoked',
    });
  });

  it('401s a non-bearer header', async () => {
    const error = await errorOf(() =>
      guard.canActivate(contextFor({ headers: { authorization: SECRET } })),
    );
    expect(error).toBeInstanceOf(UnauthorizedException);
  });
});

describe('ScopesGuard', () => {
  const guard = new ScopesGuard(new Reflector());

  class Routes {
    @RequireScopes('push:test')
    push() {}

    @RequireScopes('me:read', 'push:test')
    both() {}

    none() {}
  }
  const handler = (name: keyof Routes) => Routes.prototype[name];

  it('lets in a key with the scope', () => {
    const req = { headers: {}, apiKey: key(['push:test']) };
    expect(guard.canActivate(contextFor(req, handler('push'), Routes))).toBe(
      true,
    );
  });

  it('403s a key without the scope, naming what is required', async () => {
    const req = { headers: {}, apiKey: key(['me:read']) };
    const error = await errorOf(() =>
      guard.canActivate(contextFor(req, handler('both'), Routes)),
    );
    expect(error).toBeInstanceOf(ForbiddenException);
    expect((error as ForbiddenException).getResponse()).toMatchObject({
      error: 'insufficient_scope',
      required: ['me:read', 'push:test'],
    });
  });

  it('refuses a route that declares no scope', async () => {
    const req = { headers: {}, apiKey: key(['me:read', 'push:test']) };
    const error = await errorOf(() =>
      guard.canActivate(contextFor(req, handler('none'), Routes)),
    );
    expect(error).toBeInstanceOf(ForbiddenException);
  });

  it('401s when no key authenticated the request', async () => {
    const error = await errorOf(() =>
      guard.canActivate(contextFor({ headers: {} }, handler('push'), Routes)),
    );
    expect(error).toBeInstanceOf(UnauthorizedException);
  });
});
