import { Injectable, Logger, OnApplicationBootstrap } from '@nestjs/common';
import { FeatureFlagMode } from '@finnit/database';
import { PrismaService } from '../../services/prisma.service';
import {
  NotFoundError,
  ValidationError,
} from '../../common/exceptions/graphql-error.exception';
import type { SessionClientKind } from '../sessions/session-client';
import { isAtLeastVersion, MIN_APP_VERSION } from './app-version';
import {
  FEATURE_FLAG_CATALOG,
  FEATURE_FLAG_PLATFORMS,
  featureDescription,
  isFeatureFlagKey,
} from './feature-flags.catalog';
import { FeatureFlag, UpdateFeatureFlagInput } from './dto/feature-flag.dto';

/** Where a request comes from (headers x-finnit-client, x-finnit-app-version). */
export interface FeatureClient {
  platform: SessionClientKind;
  appVersion?: string | null;
}

/** What evaluation needs of a flag row (kept in memory a short while). */
interface FlagRule {
  key: string;
  mode: FeatureFlagMode;
  platforms: string[];
  minAppVersion: string | null;
  userIds: Set<string>;
}

/** How long flag rows stay in memory before being read again. */
const CACHE_MS = 30_000;
/** Users one flag can list. */
const MAX_FLAG_USERS = 500;

/**
 * Feature flags: which users and clients get a feature still being rolled
 * out. Rules, in order: `off` → nobody; `users` → only the listed users;
 * `everyone` → every user. Then `platforms` (empty: all; a client that
 * didn't say what it is only passes when empty) and `minAppVersion` (phones
 * only; a phone that didn't send its version doesn't pass).
 *
 * Security: `platforms` and `minAppVersion` are rollout targeting only, not
 * access control. They are read from the x-finnit-client /
 * x-finnit-app-version headers, which the client sets and can fake (anyone
 * calling the API by hand can claim to be any app version). Only the mode
 * (`off`, and `users` with its list) decides who may use a feature; a
 * feature that must stay closed to some users needs `users` or `off`.
 */
@Injectable()
export class FeatureFlagsService implements OnApplicationBootstrap {
  private readonly logger = new Logger(FeatureFlagsService.name);
  private cache: { rules: Map<string, FlagRule>; at: number } | null = null;

  constructor(private readonly prisma: PrismaService) {}

  /** Creates the catalog's missing rows (off); never changes existing ones. */
  async onApplicationBootstrap(): Promise<void> {
    try {
      const created = await this.prisma.featureFlag.createMany({
        data: FEATURE_FLAG_CATALOG.map((flag) => ({
          key: flag.key,
          mode: FeatureFlagMode.off,
        })),
        skipDuplicates: true,
      });
      if (created.count > 0) {
        this.logger.log(`Feature flags: ${created.count} new (off)`);
      }
    } catch (error) {
      // Never keeps the API from starting: a missing row means off.
      this.logger.error(
        `Feature flag catalog sync failed: ${(error as Error).message}`,
      );
    }
  }

  async isEnabled(
    key: string,
    userId: string,
    client: FeatureClient,
  ): Promise<boolean> {
    const rule = (await this.rules()).get(key);
    return rule ? passes(rule, userId, client) : false;
  }

  /** The catalog keys turned on for this user and client. */
  async enabledFor(userId: string, client: FeatureClient): Promise<string[]> {
    const rules = await this.rules();
    return FEATURE_FLAG_CATALOG.map((flag) => flag.key).filter((key) => {
      const rule = rules.get(key);
      return rule ? passes(rule, userId, client) : false;
    });
  }

  /** Admin: every catalog flag, with its users. */
  async list(): Promise<FeatureFlag[]> {
    const rows = await this.prisma.featureFlag.findMany({
      where: { key: { in: FEATURE_FLAG_CATALOG.map((flag) => flag.key) } },
      include: flagInclude,
      orderBy: { key: 'asc' },
    });
    return rows.map(toFeatureFlag);
  }

  async update(
    key: string,
    input: UpdateFeatureFlagInput,
    actorId: string,
  ): Promise<FeatureFlag> {
    assertKey(key);
    const platforms = [...new Set(input.platforms.map((p) => p.trim()))];
    const unknown = platforms.filter(
      (p) => !(FEATURE_FLAG_PLATFORMS as readonly string[]).includes(p),
    );
    if (unknown.length > 0) {
      throw new ValidationError(
        `Unknown platform: ${unknown.join(', ')} (use ${FEATURE_FLAG_PLATFORMS.join(', ')})`,
      );
    }
    const minAppVersion = input.minAppVersion?.trim() || null;
    if (minAppVersion && !MIN_APP_VERSION.test(minAppVersion)) {
      throw new ValidationError(
        'The minimum app version must look like 2, 2.4 or 2.4.1',
      );
    }
    const data = {
      mode: input.mode,
      platforms,
      minAppVersion,
      updatedById: actorId,
    };
    const row = await this.prisma.featureFlag.upsert({
      where: { key },
      create: { key, ...data },
      update: data,
      include: flagInclude,
    });
    this.invalidate();
    return toFeatureFlag(row);
  }

  /** Replaces the users a flag lists (used in the users mode). */
  async setUsers(
    key: string,
    userIds: string[],
    actorId: string,
  ): Promise<FeatureFlag> {
    assertKey(key);
    const ids = [...new Set(userIds)];
    if (ids.length > MAX_FLAG_USERS) {
      throw new ValidationError(
        `A flag can list up to ${MAX_FLAG_USERS} users`,
      );
    }
    const found = await this.prisma.user.findMany({
      where: { id: { in: ids }, deletionRequestedAt: null },
      select: { id: true },
    });
    if (found.length !== ids.length) {
      throw new NotFoundError('Some of these users do not exist');
    }
    const row = await this.prisma.$transaction(async (tx) => {
      await tx.featureFlag.upsert({
        where: { key },
        create: { key, updatedById: actorId },
        update: { updatedById: actorId },
      });
      await tx.featureFlagUser.deleteMany({
        where: { flagKey: key, userId: { notIn: ids } },
      });
      await tx.featureFlagUser.createMany({
        data: ids.map((userId) => ({ flagKey: key, userId })),
        skipDuplicates: true,
      });
      return tx.featureFlag.findUniqueOrThrow({
        where: { key },
        include: flagInclude,
      });
    });
    this.invalidate();
    return toFeatureFlag(row);
  }

  /** Drops the in-memory rows (this instance; others catch up within CACHE_MS). */
  invalidate(): void {
    this.cache = null;
  }

  private async rules(): Promise<Map<string, FlagRule>> {
    if (this.cache && Date.now() - this.cache.at < CACHE_MS) {
      return this.cache.rules;
    }
    const rows = await this.prisma.featureFlag.findMany({
      include: { users: { select: { userId: true } } },
    });
    const rules = new Map<string, FlagRule>(
      rows.map((row) => [
        row.key,
        {
          key: row.key,
          mode: row.mode,
          platforms: row.platforms,
          minAppVersion: row.minAppVersion,
          userIds: new Set(row.users.map((u) => u.userId)),
        },
      ]),
    );
    this.cache = { rules, at: Date.now() };
    return rules;
  }
}

const flagInclude = {
  users: {
    select: { user: { select: { id: true, name: true, email: true } } },
    orderBy: { createdAt: 'asc' as const },
  },
};

function passes(
  rule: FlagRule,
  userId: string,
  client: FeatureClient,
): boolean {
  if (rule.mode === FeatureFlagMode.off) return false;
  if (rule.mode === FeatureFlagMode.users && !rule.userIds.has(userId)) {
    return false;
  }
  if (rule.platforms.length > 0 && !rule.platforms.includes(client.platform)) {
    return false;
  }
  const isPhone = client.platform === 'ios' || client.platform === 'android';
  if (rule.minAppVersion && isPhone) {
    if (!client.appVersion) return false;
    return isAtLeastVersion(client.appVersion, rule.minAppVersion);
  }
  return true;
}

function assertKey(key: string): void {
  if (!isFeatureFlagKey(key)) {
    throw new ValidationError(`Unknown feature: ${key}`);
  }
}

interface FlagRow {
  key: string;
  mode: FeatureFlagMode;
  platforms: string[];
  minAppVersion: string | null;
  updatedAt: Date;
  users: { user: { id: string; name: string; email: string } }[];
}

function toFeatureFlag(row: FlagRow): FeatureFlag {
  return {
    key: row.key,
    description: featureDescription(row.key),
    mode: row.mode,
    platforms: row.platforms,
    minAppVersion: row.minAppVersion ?? undefined,
    users: row.users.map(({ user }) => user),
    updatedAt: row.updatedAt,
  };
}
