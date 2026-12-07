/**
 * Guards the API's public surface: every GraphQL query/mutation/subscription
 * and every REST route needs a JWT guard, except the short list below. A new
 * operation without @UseGuards(JwtAuthGuard) fails here instead of shipping
 * open. Public operations must also be rate-limited. The developer API
 * (`/v1`) authenticates with API keys instead: every route there needs
 * ApiKeyGuard, ScopesGuard with a declared scope, and its rate limit.
 */
import 'reflect-metadata';
import { readdirSync, statSync } from 'fs';
import { join } from 'path';
import {
  GUARDS_METADATA,
  METHOD_METADATA,
  PATH_METADATA,
} from '@nestjs/common/constants';
import { ApiKeyGuard } from './common/guards/api-key.guard';
import { ApiKeyThrottlerGuard } from './common/guards/api-key-throttler.guard';
import { REQUIRED_SCOPES, ScopesGuard } from './common/guards/scopes.guard';
import { JwtAuthGuard } from './common/guards/jwt-auth.guard';
import { JwtHttpAuthGuard } from './common/guards/jwt-http-auth.guard';
import { GqlThrottlerGuard } from './common/throttling/gql-throttler.guard';
import { DocsAuthGuard } from './modules/api-docs/docs-auth.guard';
import {
  FeatureGuard,
  REQUIRED_FEATURE,
} from './modules/feature-flags/feature.guard';

const RESOLVER_TYPE = 'graphql:resolver_type';

/** Reachable without signing in, on purpose. */
const PUBLIC_OPERATIONS = new Set([
  'AuthResolver.signIn',
  'AuthResolver.signInWithGoogle',
  'AuthResolver.signInWithApple',
  'AuthResolver.refreshToken',
  'AuthResolver.requestPasswordReset',
  'AuthResolver.resetPassword',
  'AuthResolver.validateToken',
  'WaitlistResolver.joinWaitlist',
  'SupportResolver.createSupportRequest',
  'HealthController.check',
]);
/** Public REST routes (probes) need no rate limit. */
const UNTHROTTLED_PUBLIC = new Set(['HealthController.check']);
/**
 * The API docs pages sign in with HTTP Basic (email + password, throttled)
 * instead of a JWT: only this controller may use that guard instead.
 */
const DOCS_CONTROLLER = 'ApiDocsController.';
const signsInToDocs = (op: Operation) =>
  op.id.startsWith(DOCS_CONTROLLER) && op.guards.includes(DocsAuthGuard);

function sourceFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return sourceFiles(path);
    return /\.(resolver|controller)\.ts$/.test(name) ? [path] : [];
  });
}

interface Operation {
  id: string;
  guards: unknown[];
  /** REST only: the controller's path (e.g. 'v1'). */
  controllerPath?: string;
  /** API key scopes the route requires (@RequireScopes). */
  scopes: unknown;
  /** The feature flag it requires (@RequireFeature). */
  feature: unknown;
}

/** The developer API's controllers: their path starts with this. */
const DEVELOPER_API_PATH = /^\/?v\d+(\/|$)/;

function operations(): Operation[] {
  const found: Operation[] = [];
  for (const file of sourceFiles(__dirname)) {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const exports = require(file) as Record<string, unknown>;
    for (const value of Object.values(exports)) {
      if (typeof value !== 'function') continue;
      const cls = value as { name: string; prototype: object };
      const classGuards =
        (Reflect.getMetadata(GUARDS_METADATA, cls) as unknown[]) ?? [];
      const classPath = Reflect.getMetadata(PATH_METADATA, cls) as
        | string
        | string[]
        | undefined;
      for (const key of Object.getOwnPropertyNames(cls.prototype)) {
        if (key === 'constructor') continue;
        const method = (cls.prototype as Record<string, unknown>)[key];
        if (typeof method !== 'function') continue;
        const isGraphql =
          Reflect.getMetadata(RESOLVER_TYPE, method) !== undefined;
        const isRoute =
          Reflect.getMetadata(METHOD_METADATA, method) !== undefined;
        if (!isGraphql && !isRoute) continue;
        const methodGuards =
          (Reflect.getMetadata(GUARDS_METADATA, method) as unknown[]) ?? [];
        found.push({
          id: `${cls.name}.${key}`,
          guards: [...classGuards, ...methodGuards],
          controllerPath: isRoute
            ? [classPath ?? ''].flat().join(',')
            : undefined,
          scopes:
            (Reflect.getMetadata(REQUIRED_SCOPES, method) as unknown) ??
            (Reflect.getMetadata(REQUIRED_SCOPES, cls) as unknown),
          feature:
            (Reflect.getMetadata(REQUIRED_FEATURE, method) as unknown) ??
            (Reflect.getMetadata(REQUIRED_FEATURE, cls) as unknown),
        });
      }
    }
  }
  return found;
}

describe('API auth surface', () => {
  const all = operations();

  it('finds the operations', () => {
    expect(all.length).toBeGreaterThan(100);
  });

  it('requires a JWT on everything that is not explicitly public', () => {
    const open = all
      .filter(
        (op) =>
          !op.guards.includes(JwtAuthGuard) &&
          !op.guards.includes(JwtHttpAuthGuard) &&
          !op.guards.includes(ApiKeyGuard) &&
          !signsInToDocs(op),
      )
      .map((op) => op.id)
      .sort();
    expect(open).toEqual([...PUBLIC_OPERATIONS].sort());
  });

  it('puts every docs page behind the docs sign-in', () => {
    const docs = all.filter((op) => op.id.startsWith(DOCS_CONTROLLER));
    expect(docs.length).toBeGreaterThanOrEqual(8);
    expect(docs.filter((op) => !signsInToDocs(op))).toEqual([]);
  });

  it('finds the developer API routes', () => {
    expect(
      all.some((op) => DEVELOPER_API_PATH.test(op.controllerPath ?? '')),
    ).toBe(true);
  });

  it('guards every developer API route with an API key, a scope and a rate limit', () => {
    const v1 = all.filter((op) =>
      DEVELOPER_API_PATH.test(op.controllerPath ?? ''),
    );
    const wrong = v1
      .filter((op) => {
        const key = op.guards.indexOf(ApiKeyGuard);
        const scopes = op.guards.indexOf(ScopesGuard);
        const throttle = op.guards.indexOf(ApiKeyThrottlerGuard);
        return (
          key === -1 ||
          scopes < key ||
          throttle < key ||
          !Array.isArray(op.scopes) ||
          op.scopes.length === 0 ||
          op.guards.includes(JwtHttpAuthGuard) ||
          PUBLIC_OPERATIONS.has(op.id)
        );
      })
      .map((op) => op.id);
    expect(wrong).toEqual([]);
  });

  it('uses API keys only on the developer API', () => {
    const elsewhere = all
      .filter(
        (op) =>
          (op.guards.includes(ApiKeyGuard) ||
            op.guards.includes(ScopesGuard)) &&
          !DEVELOPER_API_PATH.test(op.controllerPath ?? ''),
      )
      .map((op) => op.id);
    expect(elsewhere).toEqual([]);
  });

  it('rate-limits every public GraphQL operation', () => {
    const unthrottled = all
      .filter(
        (op) =>
          PUBLIC_OPERATIONS.has(op.id) &&
          !UNTHROTTLED_PUBLIC.has(op.id) &&
          !op.guards.includes(GqlThrottlerGuard),
      )
      .map((op) => op.id);
    expect(unthrottled).toEqual([]);
  });

  it('puts the advisor behind its feature flag (after the JWT guard)', () => {
    const advisor = all.filter(
      (op) =>
        (op.id.startsWith('AdvisorResolver.') ||
          op.id.startsWith('AdvisorController.')) &&
        op.id !== 'AdvisorResolver.advisorStatus',
    );
    expect(advisor.length).toBeGreaterThanOrEqual(10);
    const wrong = advisor
      .filter((op) => {
        const jwt = Math.max(
          op.guards.indexOf(JwtAuthGuard),
          op.guards.indexOf(JwtHttpAuthGuard),
        );
        const feature = op.guards.indexOf(FeatureGuard);
        return jwt === -1 || feature < jwt || op.feature !== 'advisor';
      })
      .map((op) => op.id);
    expect(wrong).toEqual([]);
  });
});
