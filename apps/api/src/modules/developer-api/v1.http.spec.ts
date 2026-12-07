/**
 * The /v1 routes over HTTP, with the real guards, throttler and body pipe
 * (services mocked): status codes and error shapes a client sees.
 */
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { ThrottlerModule } from '@nestjs/throttler';
import request from 'supertest';
import type { App } from 'supertest/types';
import type { User as UserRow } from '@finnit/database';
import { THROTTLER_OPTIONS } from '../../common/throttling/throttling';
import { NotFoundError } from '../../common/exceptions/graphql-error.exception';
import { ApiKeysService } from '../api-keys/api-keys.service';
import { PushService } from '../push/push.service';
import { SessionsService } from '../sessions/sessions.service';
import { PUSH_TEST_LIMIT, V1Controller } from './v1.controller';

const SECRET = 'fk_test_' + 'a'.repeat(32);
const user = {
  id: 'u1',
  email: 'ana@example.com',
  name: 'Ana',
  locale: 'es',
  role: 'user',
  createdAt: new Date('2026-01-01T00:00:00Z'),
} as UserRow;
const key = (scopes: string[]) => ({
  id: 'k1',
  userId: 'u1',
  name: 'Script',
  prefix: SECRET.slice(0, 12),
  scopes,
  expiresAt: null,
  lastUsedAt: null,
  revokedAt: null,
  createdAt: new Date('2026-01-01T00:00:00Z'),
});

describe('/v1 over HTTP', () => {
  let app: INestApplication;
  const keys = { authenticate: jest.fn() };
  const push = { devices: jest.fn(), sendTest: jest.fn() };
  const sessions = { active: jest.fn() };

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [ThrottlerModule.forRoot(THROTTLER_OPTIONS)],
      controllers: [V1Controller],
      providers: [
        { provide: ApiKeysService, useValue: keys },
        { provide: PushService, useValue: push },
        { provide: SessionsService, useValue: sessions },
      ],
    }).compile();
    app = moduleRef.createNestApplication({ logger: false });
    await app.init();
  });

  afterAll(() => app.close());

  beforeEach(() => {
    jest.resetAllMocks();
    keys.authenticate.mockImplementation((secret: string) =>
      Promise.resolve(
        secret === SECRET ? { key: key(['me:read', 'push:test']), user } : null,
      ),
    );
    push.devices.mockResolvedValue([]);
    push.sendTest.mockResolvedValue([]);
    sessions.active.mockResolvedValue([]);
  });

  const auth = { Authorization: `Bearer ${SECRET}` };
  const server = () => app.getHttpServer() as App;
  const errorOf = (res: request.Response) =>
    (res.body as { error?: string }).error;

  it('GET /v1/me answers 200 with the user', async () => {
    const res = await request(server()).get('/v1/me').set(auth);
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({
      user: { email: 'ana@example.com' },
      auth: { type: 'api_key' },
    });
  });

  it('401s without a key', async () => {
    const res = await request(server()).get('/v1/me');
    expect(res.status).toBe(401);
    expect(errorOf(res)).toBe('invalid_api_key');
  });

  it('401s an unknown, expired or revoked key', async () => {
    const res = await request(server())
      .get('/v1/me')
      .set({ Authorization: `Bearer fk_test_${'b'.repeat(32)}` });
    expect(res.status).toBe(401);
    expect(res.body).toEqual({
      error: 'invalid_api_key',
      message: 'The API key is invalid, expired or revoked',
    });
  });

  it('403s a key without the scope', async () => {
    keys.authenticate.mockResolvedValue({ key: key(['me:read']), user });
    const res = await request(server()).post('/v1/push/test').set(auth);
    expect(res.status).toBe(403);
    expect(res.body).toMatchObject({
      error: 'insufficient_scope',
      required: ['push:test'],
    });
    expect(push.sendTest).not.toHaveBeenCalled();
  });

  it('POST /v1/push/test answers 200 with or without a body', async () => {
    push.sendTest.mockResolvedValue([
      { deviceId: 'd1', status: 'ok', ticketId: 't1' },
    ]);
    const empty = await request(server()).post('/v1/push/test').set(auth);
    expect(empty.status).toBe(200);
    expect(empty.body).toEqual([
      { deviceId: 'd1', status: 'ok', ticketId: 't1' },
    ]);

    const withText = await request(server())
      .post('/v1/push/test')
      .set(auth)
      .send({ title: 'Hola', body: 'Prueba' });
    expect(withText.status).toBe(200);
    expect(push.sendTest).toHaveBeenLastCalledWith('u1', {
      title: 'Hola',
      body: 'Prueba',
    });
  });

  it('400s a body that is too long or has unknown fields', async () => {
    const long = await request(server())
      .post('/v1/push/test')
      .set(auth)
      .send({ title: 'x'.repeat(101) });
    expect(long.status).toBe(400);
    expect(errorOf(long)).toBe('invalid_request');

    const extra = await request(server())
      .post('/v1/push/test')
      .set(auth)
      .send({ to: 'ExponentPushToken[x]' });
    expect(extra.status).toBe(400);
    expect(push.sendTest).not.toHaveBeenCalled();
  });

  it('404s a device that is not the user’s', async () => {
    push.sendTest.mockRejectedValue(new NotFoundError('Push device not found'));
    const res = await request(server())
      .post('/v1/push/test/other-device')
      .set(auth);
    expect(res.status).toBe(404);
    expect(res.body).toEqual({
      error: 'not_found',
      message: 'Push device not found',
    });
  });

  it(`429s after ${PUSH_TEST_LIMIT} test pushes a minute with one key`, async () => {
    keys.authenticate.mockResolvedValue({
      key: { ...key(['push:test']), id: 'k-throttle' },
      user,
    });
    for (let i = 0; i < PUSH_TEST_LIMIT; i++) {
      const ok = await request(server()).post('/v1/push/test/d1').set(auth);
      expect(ok.status).toBe(200);
    }
    const res = await request(server()).post('/v1/push/test/d1').set(auth);
    expect(res.status).toBe(429);
    expect(errorOf(res)).toBe('rate_limited');
  });
});
