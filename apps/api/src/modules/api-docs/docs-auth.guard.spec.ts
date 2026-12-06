import type { ExecutionContext } from '@nestjs/common';
import { hashPassword } from '../../common/utils/password.util';
import type { PrismaService } from '../../services/prisma.service';
import {
  basicCredentials,
  DocsAuthGuard,
  DocsRequest,
  isInternalDocsPath,
} from './docs-auth.guard';
import { DocsHttpError } from './docs-errors';
import {
  DOCS_FAILURE_WINDOW_MS,
  DOCS_MAX_FAILURES,
  DocsLoginThrottle,
} from './docs-login-throttle';

const PASSWORD = 'correct horse battery';
const HASH = hashPassword(PASSWORD);

interface FakeUser {
  id: string;
  email: string;
  name: string;
  role: 'user' | 'admin';
  passwordHash: string | null;
  disabledAt: Date | null;
  deletionRequestedAt: Date | null;
}

const user = (over: Partial<FakeUser> = {}): FakeUser => ({
  id: 'u1',
  email: 'Ana@Example.com',
  name: 'Ana',
  role: 'user',
  passwordHash: HASH,
  disabledAt: null,
  deletionRequestedAt: null,
  ...over,
});

const basic = (email: string, password: string) =>
  `Basic ${Buffer.from(`${email}:${password}`).toString('base64')}`;

function setup(found: FakeUser | null = user()) {
  const findFirst = jest.fn().mockResolvedValue(found);
  const prisma = { user: { findFirst } } as unknown as PrismaService;
  const throttle = new DocsLoginThrottle();
  let now = 1_000_000;
  throttle.now = () => now;
  const guard = new DocsAuthGuard(prisma, throttle);
  const headersSet: Record<string, string> = {};

  async function call(path: string, authorization?: string, ip = '1.2.3.4') {
    const req = {
      path,
      ip,
      headers: authorization ? { authorization } : {},
    } as unknown as DocsRequest;
    const res = {
      set: (h: Record<string, string>) => Object.assign(headersSet, h),
    };
    const context = {
      switchToHttp: () => ({ getRequest: () => req, getResponse: () => res }),
    } as unknown as ExecutionContext;
    try {
      await guard.canActivate(context);
      return { ok: true as const, req };
    } catch (error) {
      if (error instanceof DocsHttpError) return { ok: false as const, error };
      throw error;
    }
  }

  return {
    call,
    findFirst,
    headersSet,
    advance: (ms: number) => {
      now += ms;
    },
  };
}

describe('DocsAuthGuard', () => {
  it('asks for Basic credentials when there is no header', async () => {
    const { call, headersSet } = setup();
    const result = await call('/docs');
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error.status).toBe(401);
    expect(result.error.headers['WWW-Authenticate']).toMatch(
      /^Basic realm="Finnit API docs"/,
    );
    expect(headersSet['Cache-Control']).toBe('no-store');
  });

  it('refuses a wrong password', async () => {
    const { call } = setup();
    const result = await call('/docs/client', basic('ana@example.com', 'nope'));
    expect(result).toMatchObject({ ok: false, error: { status: 401 } });
  });

  it('refuses an unknown email, a malformed header and password-less users', async () => {
    expect(
      await setup(null).call('/docs', basic('who@example.com', PASSWORD)),
    ).toMatchObject({ ok: false, error: { status: 401 } });
    expect(await setup().call('/docs', 'Basic !!!')).toMatchObject({
      ok: false,
      error: { status: 401 },
    });
    expect(
      await setup(user({ passwordHash: null })).call(
        '/docs',
        basic('ana@example.com', PASSWORD),
      ),
    ).toMatchObject({ ok: false, error: { status: 401 } });
  });

  it('refuses disabled users and users deleting their account', async () => {
    for (const over of [
      { disabledAt: new Date() },
      { deletionRequestedAt: new Date() },
    ]) {
      const result = await setup(user(over)).call(
        '/docs',
        basic('ana@example.com', PASSWORD),
      );
      expect(result).toMatchObject({ ok: false, error: { status: 401 } });
    }
  });

  it('lets a user into the client docs, case-insensitive email', async () => {
    const { call, findFirst } = setup();
    const result = await call(
      '/docs/client',
      basic(' ana@example.com ', PASSWORD),
    );
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.req.docsUser).toEqual({
      id: 'u1',
      email: 'Ana@Example.com',
      name: 'Ana',
      isAdmin: false,
    });
    expect(findFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { email: { equals: 'ana@example.com', mode: 'insensitive' } },
      }),
    );
  });

  it('keeps users out of the internal docs', async () => {
    const { call } = setup();
    for (const path of [
      '/docs/internal',
      '/docs/internal/openapi.json',
      '/docs/internal/graphql',
    ]) {
      const result = await call(path, basic('ana@example.com', PASSWORD));
      expect(result).toMatchObject({ ok: false, error: { status: 403 } });
    }
  });

  it('lets admins into the internal docs', async () => {
    const { call } = setup(user({ role: 'admin' }));
    const result = await call(
      '/docs/internal/graphql/schema.graphql',
      basic('ana@example.com', PASSWORD),
    );
    expect(result.ok).toBe(true);
  });

  it('blocks an IP after too many failures, even with the right password', async () => {
    const { call, advance } = setup();
    for (let i = 0; i < DOCS_MAX_FAILURES; i++) {
      await call('/docs', basic('ana@example.com', 'wrong'));
    }
    const blocked = await call('/docs', basic('ana@example.com', PASSWORD));
    expect(blocked).toMatchObject({ ok: false, error: { status: 429 } });
    if (!blocked.ok) {
      expect(Number(blocked.error.headers['Retry-After'])).toBeGreaterThan(0);
    }
    // Other IPs are not affected.
    expect(
      (await call('/docs', basic('ana@example.com', PASSWORD), '5.6.7.8')).ok,
    ).toBe(true);
    // The window passes.
    advance(DOCS_FAILURE_WINDOW_MS + 1);
    expect((await call('/docs', basic('ana@example.com', PASSWORD))).ok).toBe(
      true,
    );
  });

  it('does not count the browser’s first request without credentials', async () => {
    const { call } = setup();
    for (let i = 0; i < DOCS_MAX_FAILURES + 5; i++) await call('/docs');
    expect((await call('/docs', basic('ana@example.com', PASSWORD))).ok).toBe(
      true,
    );
  });
});

describe('docs auth helpers', () => {
  it('reads Basic credentials, passwords with colons included', () => {
    expect(basicCredentials(basic('a@b.c', 'p:a:ss'))).toEqual({
      email: 'a@b.c',
      password: 'p:a:ss',
    });
    expect(basicCredentials('Bearer x')).toBeNull();
    expect(basicCredentials(undefined)).toBeNull();
  });

  it('matches the internal paths only', () => {
    expect(isInternalDocsPath('/docs/internal')).toBe(true);
    expect(isInternalDocsPath('/docs/internal/graphql')).toBe(true);
    expect(isInternalDocsPath('/docs/internalx')).toBe(false);
    expect(isInternalDocsPath('/docs/client')).toBe(false);
  });
});
