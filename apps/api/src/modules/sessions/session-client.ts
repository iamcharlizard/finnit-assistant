import { BFF_SECRET_HEADER, clientIp } from '../../common/throttling/client-ip';
import { timingSafeEqual } from 'crypto';

/** Headers a client sends to describe itself when it signs in or refreshes. */
export const CLIENT_HEADER = 'x-finnit-client';
export const DEVICE_HEADER = 'x-finnit-device';
export const APP_VERSION_HEADER = 'x-finnit-app-version';
/** The browser's user agent, forwarded by the web server (trusted with the BFF secret). */
export const USER_AGENT_HEADER = 'x-finnit-user-agent';

export const SESSION_CLIENTS = ['web', 'ios', 'android', 'unknown'] as const;
export type SessionClientKind = (typeof SESSION_CLIENTS)[number];

/** What a sign-in says about where it happens. */
export interface SessionClient {
  client: SessionClientKind;
  deviceName?: string | null;
  userAgent?: string | null;
  ip?: string | null;
  appVersion?: string | null;
}

interface RequestLike {
  ip?: string;
  headers?: Record<string, string | string[] | undefined>;
  socket?: { remoteAddress?: string };
}

function header(
  req: RequestLike | undefined,
  name: string,
): string | undefined {
  const value = req?.headers?.[name];
  const one = Array.isArray(value) ? value[0] : value;
  const trimmed = one?.trim();
  return trimmed ? trimmed : undefined;
}

function fromBff(req: RequestLike, secret: string | undefined): boolean {
  const given = header(req, BFF_SECRET_HEADER);
  if (!secret || !given) return false;
  const a = Buffer.from(given);
  const b = Buffer.from(secret);
  return a.length === b.length && timingSafeEqual(a, b);
}

const cut = (value: string | undefined, max: number) =>
  value ? value.slice(0, max) : null;

/** The client described by a request's headers (no request: unknown). */
export function sessionClientOf(
  req: RequestLike | undefined,
  secret: string | undefined = process.env.FINNIT_BFF_SECRET,
): SessionClient {
  if (!req) return { client: 'unknown' };
  const kind = header(req, CLIENT_HEADER)?.toLowerCase();
  const client = (SESSION_CLIENTS as readonly string[]).includes(kind ?? '')
    ? (kind as SessionClientKind)
    : 'unknown';
  const userAgent = fromBff(req, secret)
    ? (header(req, USER_AGENT_HEADER) ?? header(req, 'user-agent'))
    : header(req, 'user-agent');
  return {
    client,
    deviceName: cut(header(req, DEVICE_HEADER), 100),
    appVersion: cut(header(req, APP_VERSION_HEADER), 40),
    userAgent: cut(userAgent, 300),
    ip: clientIp(req, secret).slice(0, 64),
  };
}
