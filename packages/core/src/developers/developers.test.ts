import { strict as assert } from 'node:assert';
import { describe, it } from 'node:test';

import { testLocalizer } from '../i18n/testing';
import {
  createApiKeyInput,
  emptyApiKeyForm,
  expiryValue,
  parseExpiry,
  validateApiKeyForm,
  type ApiKeyInfo,
  type PushDeviceInfo,
  type SessionInfo,
} from './request';
import {
  apiKeyRows,
  canCreateApiKey,
  looseDevices,
  parseUserAgent,
  pushDeviceCount,
  sessionViews,
  sinceLabel,
  testPushOutcome,
  usageExamples,
} from './view';

const es = testLocalizer('es');
const en = testLocalizer('en');
const NOW = Date.parse('2026-12-06T18:00:00Z');
const minutesAgo = (m: number) => new Date(NOW - m * 60_000).toISOString();

const key = (over: Partial<ApiKeyInfo> = {}): ApiKeyInfo => ({
  id: 'k1',
  name: 'Script',
  prefix: 'fk_live_AbC1',
  scopes: ['me:read', 'push:test'],
  createdAt: '2026-11-01T18:00:00Z',
  lastUsedAt: null,
  expiresAt: null,
  ...over,
});

const device = (over: Partial<PushDeviceInfo> = {}): PushDeviceInfo => ({
  id: 'd1',
  platform: 'ios',
  deviceName: 'iPhone de Carlos',
  model: 'iPhone 15 Pro',
  osVersion: '18.1',
  appVersion: '1.2.0 (34)',
  sessionId: 's2',
  createdAt: '2026-11-01T18:00:00Z',
  lastSeenAt: minutesAgo(5),
  ...over,
});

const session = (over: Partial<SessionInfo> = {}): SessionInfo => ({
  id: 's1',
  client: 'web',
  deviceName: null,
  userAgent:
    'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
  appVersion: null,
  ip: '1.2.3.4',
  createdAt: '2026-12-01T18:00:00Z',
  lastSeenAt: minutesAgo(0),
  expiresAt: '2026-12-13T18:00:00Z',
  current: false,
  devices: [],
  ...over,
});

describe('developers: create-key form', () => {
  it('needs a name and a scope', () => {
    assert.deepEqual(validateApiKeyForm({ ...emptyApiKeyForm(), name: '  ', scopes: [] }), {
      name: 'nameRequired',
      scopes: 'scopesRequired',
    });
    assert.deepEqual(validateApiKeyForm({ ...emptyApiKeyForm(), name: 'x'.repeat(61) }), { name: 'nameTooLong' });
    assert.deepEqual(validateApiKeyForm({ ...emptyApiKeyForm(), name: 'Script' }), {});
  });

  it('sends the trimmed name and the scopes in catalog order', () => {
    assert.deepEqual(
      createApiKeyInput({ name: ' Script ', scopes: ['push:test', 'me:read'], expiresInDays: null }),
      { name: 'Script', scopes: ['me:read', 'push:test'], expiresInDays: null },
    );
  });

  it('round-trips the expiry select', () => {
    assert.equal(parseExpiry(expiryValue(365)), 365);
    assert.equal(parseExpiry(expiryValue(null)), null);
    assert.equal(parseExpiry('7'), null);
  });
});

describe('developers: keys table', () => {
  it('shows the prefix, scopes, dates and expiry, newest first', () => {
    const rows = apiKeyRows(
      [
        key(),
        key({
          id: 'k2',
          name: 'Old',
          createdAt: '2026-10-01T18:00:00Z',
          lastUsedAt: minutesAgo(90),
          expiresAt: '2026-11-30T18:00:00Z',
          scopes: ['me:read', 'future:scope'],
        }),
      ],
      es,
      NOW,
    );
    assert.deepEqual(
      rows.map((r) => r.id),
      ['k1', 'k2'],
    );
    assert.equal(rows[0]!.prefix, 'fk_live_AbC1…');
    assert.equal(rows[0]!.createdAt, '1 de noviembre de 2026');
    assert.equal(rows[0]!.lastUsed, 'Sin usar');
    assert.equal(rows[0]!.expires, 'No vence');
    assert.deepEqual(
      rows[0]!.scopes.map((s) => s.label),
      ['Leer tu cuenta', 'Notificaciones de prueba'],
    );
    assert.equal(rows[1]!.lastUsed, 'hace 1 h');
    assert.equal(rows[1]!.expires, 'Vencida');
    assert.equal(rows[1]!.expired, true);
    assert.equal(rows[1]!.scopes[1]!.label, 'future:scope');
  });

  it('allows up to ten keys', () => {
    assert.equal(canCreateApiKey(Array.from({ length: 9 }, (_, i) => key({ id: String(i) }))), true);
    assert.equal(canCreateApiKey(Array.from({ length: 10 }, (_, i) => key({ id: String(i) }))), false);
  });
});

describe('developers: time', () => {
  it('says how long ago', () => {
    assert.equal(sinceLabel(minutesAgo(0), es, NOW), 'hace un momento');
    assert.equal(sinceLabel(minutesAgo(12), es, NOW), 'hace 12 min');
    assert.equal(sinceLabel(minutesAgo(60 * 30), es, NOW), 'ayer');
    assert.equal(sinceLabel(minutesAgo(60 * 24 * 3), en, NOW), '3 days ago');
    assert.equal(sinceLabel('2026-10-14T18:00:00Z', es, NOW), 'el 14 oct');
    assert.equal(sinceLabel(null, es, NOW), 'Nunca');
  });
});

describe('developers: sessions', () => {
  it('names browsers from the user agent', () => {
    assert.deepEqual(parseUserAgent(session().userAgent), { browser: 'Chrome', os: 'macOS' });
    assert.deepEqual(
      parseUserAgent(
        'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1',
      ),
      { browser: 'Safari', os: 'iOS' },
    );
    assert.deepEqual(
      parseUserAgent('Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/131.0 Safari/537.36 Edg/131.0'),
      { browser: 'Edge', os: 'Windows' },
    );
    assert.deepEqual(parseUserAgent(null), { browser: null, os: null });
  });

  it('lists this session first, then by activity, with their devices', () => {
    const views = sessionViews(
      [
        session({ id: 's3', client: 'android', deviceName: null, lastSeenAt: minutesAgo(600) }),
        session({
          id: 's2',
          client: 'ios',
          deviceName: 'iPhone de Carlos',
          userAgent: null,
          appVersion: '1.2.0 (34)',
          lastSeenAt: minutesAgo(30),
          devices: [device()],
        }),
        session({ current: true }),
      ],
      es,
      NOW,
    );
    assert.deepEqual(
      views.map((v) => v.id),
      ['s1', 's2', 's3'],
    );
    assert.equal(views[0]!.title, 'Chrome en macOS');
    assert.equal(views[0]!.lastSeen, 'Activa ahora');
    assert.equal(views[0]!.canRevoke, false);
    assert.equal(views[1]!.title, 'iPhone de Carlos');
    assert.equal(views[1]!.detail, 'App 1.2.0 (34) · Inició el 1 dic');
    assert.equal(views[1]!.lastSeen, 'hace 30 min');
    assert.equal(views[1]!.canRevoke, true);
    assert.deepEqual(views[1]!.devices[0], {
      id: 'd1',
      title: 'iPhone de Carlos',
      detail: 'iPhone 15 Pro · iOS 18.1 · App 1.2.0 (34)',
      lastSeen: 'hace 5 min',
    });
    assert.equal(views[2]!.title, 'Android');
  });

  it('keeps devices without a session apart and counts every device once', () => {
    const sessions = [session({ id: 's2', devices: [device()] })];
    const devices = [device(), device({ id: 'd2', sessionId: null, deviceName: null, model: 'Pixel 8', platform: 'android', osVersion: '15', appVersion: null })];
    const loose = looseDevices(devices, sessions, es, NOW);
    assert.deepEqual(
      loose.map((d) => [d.id, d.title, d.detail]),
      [['d2', 'Pixel 8', 'Android 15']],
    );
    assert.equal(pushDeviceCount(devices, sessions), 2);
  });
});

describe('developers: test pushes', () => {
  it('summarises the results per device', () => {
    const outcome = testPushOutcome(
      [
        { deviceId: 'd1', status: 'ok', error: null, ticketId: 't1' },
        { deviceId: 'd2', status: 'error', error: 'DeviceNotRegistered', ticketId: null },
      ],
      { d1: 'iPhone de Carlos' },
      es,
    );
    assert.equal(outcome.ok, false);
    assert.equal(outcome.message, 'Enviada a 1 dispositivo; 1 falló');
    assert.deepEqual(outcome.lines, [
      { deviceId: 'd1', title: 'iPhone de Carlos', ok: true, text: 'Enviada' },
      { deviceId: 'd2', title: 'd2', ok: false, text: 'Falló: DeviceNotRegistered' },
    ]);
    assert.equal(
      testPushOutcome([{ deviceId: 'd1', status: 'ok', error: null, ticketId: null }], {}, en).message,
      'Test sent to 1 device',
    );
    assert.equal(testPushOutcome([], {}, es).ok, false);
  });
});

describe('developers: usage', () => {
  it('builds curl examples on the API base', () => {
    const examples = usageExamples('https://api.finnit.mx/graphql');
    assert.equal(examples.docsUrl, 'https://api.finnit.mx/docs/client');
    assert.match(examples.me, /Authorization: Bearer \$FINNIT_API_KEY/);
    assert.match(examples.me, /https:\/\/api\.finnit\.mx\/v1\/me$/);
    assert.match(examples.pushOne, /\/v1\/push\/test\/<deviceId>$/);
  });
});
