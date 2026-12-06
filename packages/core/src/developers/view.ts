/** Ajustes → Desarrolladores: pure view builders (keys table, sessions, test results, curl). */
import { dayKeyOf, fullDate, shortDate } from '../finance/dates';
import type { Localizer } from '../i18n/translator';
import {
  API_KEY_SCOPES,
  MAX_API_KEYS,
  type ApiKeyInfo,
  type ApiKeyScope,
  type PushDeviceInfo,
  type SessionInfo,
  type TestPushResult,
} from './request';

// Time

/** "hace un momento", "hace 5 min", "hace 3 h", "ayer", "hace 4 días", then "el 14 oct". */
export function sinceLabel(iso: string | null, { locale, t }: Localizer, now = Date.now()): string {
  if (!iso) return t('developers.time.never');
  const minutes = Math.floor((now - new Date(iso).getTime()) / 60_000);
  if (minutes < 1) return t('developers.time.justNow');
  if (minutes < 60) return t('developers.time.minutes', { count: minutes });
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return t('developers.time.hours', { count: hours });
  const days = Math.floor(hours / 24);
  if (days === 1) return t('developers.time.yesterday');
  if (days < 7) return t('developers.time.days', { count: days });
  return t('developers.time.on', { date: shortDate(dayKeyOf(iso), locale) });
}

// API keys

const SCOPE_KEYS: Record<ApiKeyScope, 'meRead' | 'pushTest'> = {
  'me:read': 'meRead',
  'push:test': 'pushTest',
};

function isKnownScope(scope: string): scope is ApiKeyScope {
  return (API_KEY_SCOPES as readonly string[]).includes(scope);
}

export interface ScopeOption {
  scope: ApiKeyScope;
  label: string;
  description: string;
}

/** The scopes a new key can get, with what each allows. */
export function scopeOptions({ t }: Localizer): ScopeOption[] {
  return API_KEY_SCOPES.map((scope) => ({
    scope,
    label: t(`developers.scopes.${SCOPE_KEYS[scope]}.label`),
    description: t(`developers.scopes.${SCOPE_KEYS[scope]}.description`),
  }));
}

/** A scope's short name; one the app doesn't know yet shows as the API names it. */
export function scopeLabel(scope: string, { t }: Localizer): string {
  return isKnownScope(scope) ? t(`developers.scopes.${SCOPE_KEYS[scope]}.label`) : scope;
}

export interface ApiKeyRow {
  id: string;
  name: string;
  /** "fk_live_AbC1…" */
  prefix: string;
  scopes: { scope: string; label: string }[];
  createdAt: string;
  /** ISO, for sorting. */
  createdAtIso: string;
  lastUsed: string;
  expires: string;
  expired: boolean;
}

export function apiKeyRows(keys: ApiKeyInfo[], localizer: Localizer, now = Date.now()): ApiKeyRow[] {
  const { locale, t } = localizer;
  return [...keys]
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .map((key) => {
      const expired = key.expiresAt !== null && new Date(key.expiresAt).getTime() <= now;
      return {
        id: key.id,
        name: key.name,
        prefix: `${key.prefix}…`,
        scopes: key.scopes.map((scope) => ({ scope, label: scopeLabel(scope, localizer) })),
        createdAt: fullDate(dayKeyOf(key.createdAt), locale),
        createdAtIso: key.createdAt,
        lastUsed: key.lastUsedAt ? sinceLabel(key.lastUsedAt, localizer, now) : t('developers.apiKeys.neverUsed'),
        expires: expired
          ? t('developers.apiKeys.expired')
          : key.expiresAt
            ? fullDate(dayKeyOf(key.expiresAt), locale)
            : t('developers.apiKeys.noExpiry'),
        expired,
      };
    });
}

/** Whether another key can be created (the API allows MAX_API_KEYS active ones). */
export function canCreateApiKey(keys: ApiKeyInfo[]): boolean {
  return keys.length < MAX_API_KEYS;
}

/** The expiry select's options. */
export function expiryLabel(days: number | null, { t }: Localizer): string {
  return days === null ? t('developers.create.expiryNever') : t('developers.create.expiryDays', { days });
}

// Sessions and devices

/** Browser and OS from a user agent ("Chrome", "macOS"); null when not recognised. */
export function parseUserAgent(userAgent: string | null): { browser: string | null; os: string | null } {
  if (!userAgent) return { browser: null, os: null };
  const ua = userAgent;
  const browser = /Edg(e|A|iOS)?\//.test(ua)
    ? 'Edge'
    : /OPR\/|Opera/.test(ua)
      ? 'Opera'
      : /Firefox\/|FxiOS\//.test(ua)
        ? 'Firefox'
        : /SamsungBrowser\//.test(ua)
          ? 'Samsung Internet'
          : /Chrome\/|CriOS\//.test(ua)
            ? 'Chrome'
            : /Safari\//.test(ua)
              ? 'Safari'
              : null;
  const os = /iPhone|iPod/.test(ua)
    ? 'iOS'
    : /iPad/.test(ua)
      ? 'iPadOS'
      : /Android/.test(ua)
        ? 'Android'
        : /CrOS/.test(ua)
          ? 'ChromeOS'
          : /Mac OS X|Macintosh/.test(ua)
            ? 'macOS'
            : /Windows/.test(ua)
              ? 'Windows'
              : /Linux/.test(ua)
                ? 'Linux'
                : null;
  return { browser, os };
}

export type ClientKind = 'web' | 'ios' | 'android' | 'other';

function clientKind(client: string): ClientKind {
  return client === 'web' || client === 'ios' || client === 'android' ? client : 'other';
}

export interface DeviceView {
  id: string;
  title: string;
  /** "iPhone 15 Pro · iOS 18.1 · App 1.2.0 (34)" */
  detail: string | null;
  lastSeen: string;
}

export interface SessionView {
  id: string;
  client: ClientKind;
  title: string;
  /** "App 1.2.0 (34) · Inició el 14 oct" */
  detail: string;
  lastSeen: string;
  current: boolean;
  /** Other sessions can be closed from here; this one signs out from the profile menu. */
  canRevoke: boolean;
  devices: DeviceView[];
}

function platformName(platform: string): string {
  return platform === 'ios' ? 'iOS' : platform === 'android' ? 'Android' : platform;
}

export function deviceView(device: PushDeviceInfo, localizer: Localizer, now = Date.now()): DeviceView {
  const { t } = localizer;
  const os = device.osVersion ? `${platformName(device.platform)} ${device.osVersion}` : platformName(device.platform);
  const parts = [
    device.deviceName && device.model && device.model !== device.deviceName ? device.model : null,
    os,
    device.appVersion ? t('developers.sessions.appVersion', { version: device.appVersion }) : null,
  ].filter((part): part is string => Boolean(part));
  return {
    id: device.id,
    title: device.deviceName ?? device.model ?? t(`developers.sessions.clients.${device.platform === 'android' ? 'android' : 'ios'}`),
    detail: parts.length ? parts.join(' · ') : null,
    lastSeen: sinceLabel(device.lastSeenAt ?? device.createdAt, localizer, now),
  };
}

function sessionTitle(session: SessionInfo, kind: ClientKind, { t }: Localizer): string {
  if (kind === 'web') {
    const { browser, os } = parseUserAgent(session.userAgent);
    if (browser && os) return t('developers.sessions.browserOn', { browser, os });
    return browser ?? session.deviceName ?? t('developers.sessions.clients.web');
  }
  if (session.deviceName) return session.deviceName;
  return t(`developers.sessions.clients.${kind}`);
}

/** The current session first, then by last activity. */
export function sessionViews(sessions: SessionInfo[], localizer: Localizer, now = Date.now()): SessionView[] {
  const { locale, t } = localizer;
  const lastSeen = (session: SessionInfo) => session.lastSeenAt ?? session.createdAt;
  return [...sessions]
    .sort((a, b) => Number(b.current) - Number(a.current) || lastSeen(b).localeCompare(lastSeen(a)))
    .map((session) => {
      const kind = clientKind(session.client);
      const signedIn = t('developers.sessions.signedInAt', { date: shortDate(dayKeyOf(session.createdAt), locale) });
      const detail = [
        session.appVersion ? t('developers.sessions.appVersion', { version: session.appVersion }) : null,
        signedIn,
      ]
        .filter((part): part is string => Boolean(part))
        .join(' · ');
      return {
        id: session.id,
        client: kind,
        title: sessionTitle(session, kind, localizer),
        detail,
        lastSeen: session.current ? t('developers.sessions.activeNow') : sinceLabel(lastSeen(session), localizer, now),
        current: session.current,
        canRevoke: !session.current,
        devices: session.devices.map((device) => deviceView(device, localizer, now)),
      };
    });
}

/** Push devices no listed session holds (registered before sessions existed). */
export function looseDevices(
  devices: PushDeviceInfo[],
  sessions: SessionInfo[],
  localizer: Localizer,
  now = Date.now(),
): DeviceView[] {
  const held = new Set(sessions.flatMap((session) => session.devices.map((device) => device.id)));
  return devices.filter((device) => !held.has(device.id)).map((device) => deviceView(device, localizer, now));
}

/** How many devices a "send to all" reaches. */
export function pushDeviceCount(devices: PushDeviceInfo[], sessions: SessionInfo[]): number {
  return new Set([...devices, ...sessions.flatMap((session) => session.devices)].map((device) => device.id)).size;
}

// Test pushes

export interface TestPushOutcome {
  /** "Prueba enviada a 2 dispositivos" (with how many failed). */
  message: string;
  ok: boolean;
  lines: { deviceId: string; title: string; ok: boolean; text: string }[];
}

export function testPushOutcome(
  results: TestPushResult[],
  titles: Record<string, string>,
  { t }: Localizer,
): TestPushOutcome {
  const failed = results.filter((result) => result.status !== 'ok').length;
  const sent = results.length - failed;
  const message =
    results.length === 0
      ? t('developers.test.noDevices')
      : failed === 0
        ? t('developers.test.sent', { count: sent })
        : t('developers.test.partly', { count: sent, failed });
  return {
    message,
    ok: results.length > 0 && failed === 0,
    lines: results.map((result) => ({
      deviceId: result.deviceId,
      title: titles[result.deviceId] ?? result.deviceId,
      ok: result.status === 'ok',
      text:
        result.status === 'ok'
          ? t('developers.test.ok')
          : t('developers.test.error', { error: result.error ?? t('developers.test.unknownError') }),
    })),
  };
}

// Using the API

/** The API's public address without a trailing slash. */
export function apiBase(url: string): string {
  return url.replace(/\/graphql\/?$/, '').replace(/\/+$/, '');
}

export interface UsageExamples {
  me: string;
  pushAll: string;
  pushOne: string;
  docsUrl: string;
}

/** curl examples for the REST API; the key goes in $FINNIT_API_KEY. */
export function usageExamples(baseUrl: string): UsageExamples {
  const base = apiBase(baseUrl);
  const auth = '-H "Authorization: Bearer $FINNIT_API_KEY"';
  return {
    me: `curl ${auth} \\\n  ${base}/v1/me`,
    pushAll: `curl -X POST ${auth} \\\n  -H "Content-Type: application/json" \\\n  -d '{"title":"Finnit","body":"Test"}' \\\n  ${base}/v1/push/test`,
    pushOne: `curl -X POST ${auth} \\\n  ${base}/v1/push/test/<deviceId>`,
    docsUrl: `${base}/docs/client`,
  };
}
