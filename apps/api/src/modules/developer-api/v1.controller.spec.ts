import { BadRequestException, NotFoundException } from '@nestjs/common';
import type {
  PushDevice,
  User as UserRow,
  UserSession,
} from '@finnit/database';
import {
  NotFoundError,
  ValidationError,
} from '../../common/exceptions/graphql-error.exception';
import { toPushDeviceInfo } from '../../common/types/models/push-device.model';
import type { ApiKeyRecord } from '../api-keys/api-keys.service';
import type { PushService } from '../push/push.service';
import type { SessionsService } from '../sessions/sessions.service';
import { V1Controller } from './v1.controller';

const NOW = new Date('2026-12-06T18:00:00Z');

const user = {
  id: 'u1',
  email: 'ana@example.com',
  name: 'Ana',
  locale: 'es',
  role: 'user',
  createdAt: NOW,
  passwordHash: 'salt:hash',
  privacyPinHash: 'pin-hash',
  tokenVersion: 3,
  disabledAt: null,
} as unknown as UserRow;

const apiKey: ApiKeyRecord = {
  id: 'k1',
  userId: 'u1',
  name: 'Script',
  prefix: 'fk_test_abcd',
  scopes: ['me:read', 'push:test'],
  expiresAt: null,
  lastUsedAt: NOW,
  revokedAt: null,
  createdAt: NOW,
};

const device: PushDevice = {
  id: 'd1',
  userId: 'u1',
  token: 'ExponentPushToken[secret]',
  platform: 'ios',
  deviceName: 'iPhone de Ana',
  model: 'iPhone 17 Pro',
  osVersion: '26.1',
  appVersion: '1.4.0 (52)',
  sessionId: 's1',
  createdAt: NOW,
  lastSeenAt: NOW,
};

const session = {
  id: 's1',
  userId: 'u1',
  tokenVersion: 3,
  client: 'ios',
  deviceName: 'iPhone de Ana',
  userAgent: null,
  ip: '10.0.0.1',
  appVersion: '1.4.0 (52)',
  createdAt: NOW,
  lastSeenAt: NOW,
  expiresAt: NOW,
  revokedAt: null,
  pushDevices: [device],
} as unknown as UserSession & { pushDevices: PushDevice[] };

describe('V1Controller', () => {
  let sessions: { active: jest.Mock };
  let push: { devices: jest.Mock; sendTest: jest.Mock };
  let controller: V1Controller;
  const req = { headers: {}, user, apiKey };

  beforeEach(() => {
    sessions = { active: jest.fn().mockResolvedValue([session]) };
    push = {
      devices: jest.fn().mockResolvedValue([toPushDeviceInfo(device)]),
      sendTest: jest.fn(),
    };
    controller = new V1Controller(
      sessions as unknown as SessionsService,
      push as unknown as PushService,
    );
  });

  describe('GET /v1/me', () => {
    it('returns the user, key, sessions and devices', async () => {
      const me = await controller.me(req);
      expect(me.user).toEqual({
        id: 'u1',
        email: 'ana@example.com',
        name: 'Ana',
        locale: 'es',
        role: 'user',
        createdAt: NOW,
      });
      expect(me.auth).toEqual({
        type: 'api_key',
        key: {
          id: 'k1',
          name: 'Script',
          prefix: 'fk_test_abcd',
          scopes: ['me:read', 'push:test'],
          createdAt: NOW,
          lastUsedAt: NOW,
          expiresAt: null,
        },
      });
      expect(me.sessions).toHaveLength(1);
      expect(me.sessions[0]).toMatchObject({ id: 's1', client: 'ios' });
      expect(me.sessions[0]).not.toHaveProperty('current');
      expect(me.sessions[0].devices[0]).toMatchObject({ id: 'd1' });
      expect(me.devices).toEqual([toPushDeviceInfo(device)]);
      expect(sessions.active).toHaveBeenCalledWith(user);
      expect(push.devices).toHaveBeenCalledWith('u1');
    });

    it('never returns secrets, tokens or hashes', async () => {
      const json = JSON.stringify(await controller.me(req));
      for (const secret of [
        'ExponentPushToken',
        'salt:hash',
        'pin-hash',
        'keyHash',
        'passwordHash',
        'tokenVersion',
        '"token"',
      ]) {
        expect(json).not.toContain(secret);
      }
    });
  });

  describe('POST /v1/push/test', () => {
    it('sends to every device', async () => {
      const results = [{ deviceId: 'd1', status: 'ok', ticketId: 't1' }];
      push.sendTest.mockResolvedValue(results);
      await expect(
        controller.testPushAll(req, { title: 'Hola' }),
      ).resolves.toBe(results);
      expect(push.sendTest).toHaveBeenCalledWith('u1', {
        title: 'Hola',
        body: undefined,
      });
    });

    it('sends to one of the user’s devices', async () => {
      push.sendTest.mockResolvedValue([]);
      await controller.testPushOne(req, 'd1', {});
      expect(push.sendTest).toHaveBeenCalledWith('u1', {
        deviceId: 'd1',
        title: undefined,
        body: undefined,
      });
    });

    it('404s a device that is not the user’s', async () => {
      push.sendTest.mockRejectedValue(
        new NotFoundError('Push device not found'),
      );
      const error = await controller
        .testPushOne(req, 'someone-elses', {})
        .catch((e: unknown) => e);
      expect(error).toBeInstanceOf(NotFoundException);
      expect((error as NotFoundException).getResponse()).toEqual({
        error: 'not_found',
        message: 'Push device not found',
      });
    });

    it('400s what the service refuses', async () => {
      push.sendTest.mockRejectedValue(new ValidationError('Title too long'));
      await expect(controller.testPushAll(req, {})).rejects.toBeInstanceOf(
        BadRequestException,
      );
    });
  });
});
