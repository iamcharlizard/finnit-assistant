import { Injectable, Logger } from '@nestjs/common';
import { createHash, randomBytes } from 'crypto';
import type { ApiKey, User as UserRow } from '@finnit/database';
import { PrismaService } from '../../services/prisma.service';
import {
  NotFoundError,
  ValidationError,
} from '../../common/exceptions/graphql-error.exception';
import {
  API_KEY_EXPIRY_DAYS,
  API_KEY_NAME_MAX,
  type ApiKeyInfo,
  type CreateApiKeyInput,
  type CreatedApiKey,
  toApiKeyInfo,
} from './dto/api-key.dto';
import { API_KEY_SCOPES, isApiKeyScope } from './scopes';

/** Most active (not revoked, not expired) keys a user may have. */
export const MAX_ACTIVE_API_KEYS = 10;
/** `lastUsedAt` is written at most this often per key. */
export const LAST_USED_RESOLUTION_MS = 60_000;
/** Characters of the secret kept to recognize the key. */
export const API_KEY_PREFIX_LENGTH = 12;
const SECRET_LENGTH = 32;
const BASE62 = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz';
const DAY_MS = 24 * 60 * 60 * 1000;

/** A key without its hash: what guards put on the request. */
export type ApiKeyRecord = Omit<ApiKey, 'keyHash'>;

export interface ApiKeyAuth {
  key: ApiKeyRecord;
  user: UserRow;
}

/** `fk_live_` in production, `fk_test_` anywhere else. */
export function apiKeyLabel(env = process.env.NODE_ENV): string {
  return env === 'production' ? 'fk_live_' : 'fk_test_';
}

/** A secret looks like one of ours (either environment). */
export function looksLikeApiKey(secret: string): boolean {
  return /^fk_(live|test)_[0-9A-Za-z]{32}$/.test(secret);
}

/** Uniform base62 characters (bytes ≥ 248 are dropped to avoid bias). */
function base62(length: number): string {
  let out = '';
  while (out.length < length) {
    for (const byte of randomBytes(length * 2)) {
      if (byte >= 248) continue;
      out += BASE62[byte % 62];
      if (out.length === length) break;
    }
  }
  return out;
}

export function hashApiKey(secret: string): string {
  return createHash('sha256').update(secret).digest('hex');
}

function withoutHash(row: ApiKey): ApiKeyRecord {
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  const { keyHash, ...rest } = row;
  return rest;
}

/**
 * Per-user API keys for the developer REST API. Only the secret's sha256 is
 * stored; the secret itself is returned once, when the key is created.
 */
@Injectable()
export class ApiKeysService {
  private readonly logger = new Logger(ApiKeysService.name);

  constructor(private readonly prisma: PrismaService) {}

  async create(
    userId: string,
    input: CreateApiKeyInput,
    now = new Date(),
  ): Promise<CreatedApiKey> {
    const name = input.name?.trim() ?? '';
    if (name.length < 1 || name.length > API_KEY_NAME_MAX) {
      throw new ValidationError(
        `Name must be 1 to ${API_KEY_NAME_MAX} characters`,
      );
    }
    const scopes = [...new Set(input.scopes ?? [])];
    if (scopes.length === 0) {
      throw new ValidationError('Choose at least one scope');
    }
    const unknown = scopes.filter((s) => !isApiKeyScope(s));
    if (unknown.length > 0) {
      throw new ValidationError(
        `Unknown scopes: ${unknown.join(', ')} (valid: ${API_KEY_SCOPES.join(', ')})`,
      );
    }
    const days = input.expiresInDays ?? null;
    if (
      days !== null &&
      !(API_KEY_EXPIRY_DAYS as readonly number[]).includes(days)
    ) {
      throw new ValidationError(
        `expiresInDays must be ${API_KEY_EXPIRY_DAYS.join(', ')} or null`,
      );
    }

    const active = await this.prisma.apiKey.count({
      where: {
        userId,
        revokedAt: null,
        OR: [{ expiresAt: null }, { expiresAt: { gt: now } }],
      },
    });
    if (active >= MAX_ACTIVE_API_KEYS) {
      throw new ValidationError(
        `You can have at most ${MAX_ACTIVE_API_KEYS} active API keys: revoke one first`,
      );
    }

    const secret = apiKeyLabel() + base62(SECRET_LENGTH);
    const row = await this.prisma.apiKey.create({
      data: {
        userId,
        name,
        prefix: secret.slice(0, API_KEY_PREFIX_LENGTH),
        keyHash: hashApiKey(secret),
        // In the list's order, whatever order they were picked in.
        scopes: API_KEY_SCOPES.filter((s) => scopes.includes(s)),
        expiresAt:
          days === null ? null : new Date(now.getTime() + days * DAY_MS),
        createdAt: now,
      },
    });
    this.logger.log(`API key ${row.id} created for user ${userId}`);
    return { key: toApiKeyInfo(row), secret };
  }

  /** The user's keys not revoked (expired ones too), newest first. */
  async list(userId: string): Promise<ApiKeyInfo[]> {
    const rows = await this.prisma.apiKey.findMany({
      where: { userId, revokedAt: null },
      orderBy: { createdAt: 'desc' },
    });
    return rows.map(toApiKeyInfo);
  }

  /** Revokes one of the user's keys; it stops working at once. */
  async revoke(userId: string, id: string, now = new Date()): Promise<boolean> {
    const key = await this.prisma.apiKey.findFirst({
      where: { id, userId },
      select: { id: true, revokedAt: true },
    });
    if (!key) throw new NotFoundError('API key not found');
    if (!key.revokedAt) {
      await this.prisma.apiKey.update({
        where: { id },
        data: { revokedAt: now },
      });
      this.logger.log(`API key ${id} revoked by user ${userId}`);
    }
    return true;
  }

  /**
   * The key and its user for a secret, or null when it doesn't exist, was
   * revoked, expired, or its user is disabled or deleting their account.
   */
  async authenticate(
    secret: string,
    now = new Date(),
  ): Promise<ApiKeyAuth | null> {
    if (!looksLikeApiKey(secret)) return null;
    const row = await this.prisma.apiKey.findUnique({
      where: { keyHash: hashApiKey(secret) },
      include: { user: true },
    });
    if (!row) return null;
    const { user, ...key } = row;
    if (key.revokedAt || (key.expiresAt && key.expiresAt <= now)) return null;
    if (user.disabledAt || user.deletionRequestedAt) return null;

    if (
      !key.lastUsedAt ||
      now.getTime() - key.lastUsedAt.getTime() >= LAST_USED_RESOLUTION_MS
    ) {
      try {
        await this.prisma.apiKey.update({
          where: { id: key.id },
          data: { lastUsedAt: now },
        });
        key.lastUsedAt = now;
      } catch (error) {
        // Bookkeeping only: never fail the call for it.
        this.logger.warn(
          `Could not update lastUsedAt of API key ${key.id}: ${(error as Error).message}`,
        );
      }
    }
    return { key: withoutHash(key), user };
  }
}
