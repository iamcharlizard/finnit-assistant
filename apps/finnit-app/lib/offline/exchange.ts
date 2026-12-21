import {
  CombinedError,
  makeErrorResult,
  makeResult,
  stringifyDocument,
  type Exchange,
  type Operation,
  type OperationResult,
} from 'urql';
import {
  filter,
  fromPromise,
  makeSubject,
  merge,
  mergeMap,
  pipe,
  share,
} from 'wonka';

import { ADVISOR_ROOT_FIELDS } from '@finnit/core/advisor/request';
import { todayKey } from '@finnit/core/finance/dates';
import {
  executeLocal,
  type LocalContext,
} from '@finnit/core/offline/local-graphql';
import { LOCAL_ROOTS, operationCoverage } from '@finnit/core/offline/roots';

import { privacyUnlockToken } from '@/lib/session/storage';

import { offlineSync, SYNC_OPERATIONS } from './sync-service';

/** The language the device answers category names in (set by I18nProvider). */
let localLocale = 'es';
export function setOfflineLocale(locale: string) {
  localLocale = locale;
}

/** What this file reads of a document (@0no-co/graphql.web 1.3's types don't narrow urql's union). */
type DocumentShape = {
  definitions: readonly { kind: string; name?: { value: string } }[];
};

function operationName(operation: Operation): string {
  const def = (operation.query as unknown as DocumentShape).definitions.find(
    (d) => d.kind === 'OperationDefinition',
  );
  return def?.name?.value || 'anonymous';
}

/** The same operation with the same variables (keys in a stable order). */
function cacheKey(operation: Operation, text: string): string {
  const stable = (value: unknown): unknown =>
    value && typeof value === 'object' && !Array.isArray(value)
      ? Object.fromEntries(
          Object.keys(value as object)
            .sort()
            .map((k) => [k, stable((value as Record<string, unknown>)[k])]),
        )
      : Array.isArray(value)
        ? value.map(stable)
        : value;
  return `${operationName(operation)}:${hash(text)}:${JSON.stringify(stable(operation.variables ?? {}))}`;
}

/** A short stable hash of an operation's text (two operations with one name never share a key). */
function hash(text: string): string {
  let h = 5381;
  for (let i = 0; i < text.length; i++)
    h = ((h * 33) ^ text.charCodeAt(i)) >>> 0;
  return h.toString(36);
}

const texts = new WeakMap<object, string>();
function textOf(operation: Operation): string {
  let text = texts.get(operation.query);
  if (text === undefined) {
    text = stringifyDocument(
      operation.query as Parameters<typeof stringifyDocument>[0],
    );
    texts.set(operation.query, text);
  }
  return text;
}

/**
 * Root fields that are online only: their answers are never kept on the
 * device nor answered from it (the advisor's private conversations, the
 * financial health computed by the server, the feature flags, which the
 * FeaturesProvider keeps itself). Without a connection they fail as such.
 */
const ONLINE_ONLY_ROOTS: ReadonlySet<string> = new Set<string>([
  ...ADVISOR_ROOT_FIELDS,
  'financialHealth',
  'savingsGoal',
  'setSavingsTarget',
  'myFeatures',
]);

const isOnlineOnly = (operation: Operation) =>
  operationCoverage(textOf(operation)).fields.some((field) =>
    ONLINE_ONLY_ROOTS.has(field),
  );

/** A local write the API would refuse, as the API's error (screens show the same message). */
function localError(operation: Operation, error: unknown): OperationResult {
  const message = error instanceof Error ? error.message : String(error);
  const code = (error as { code?: string } | null)?.code ?? 'VALIDATION_ERROR';
  return makeErrorResult(
    operation,
    new CombinedError({
      graphQLErrors: [{ message, extensions: { code } }] as never,
    }),
  );
}

/** A result that says only the server can do it. */
const isOffline = (result: OperationResult) =>
  result.error?.networkError?.message === 'OFFLINE';

function offlineError(operation: Operation): OperationResult {
  return makeErrorResult(
    operation,
    new CombinedError({ networkError: new Error('OFFLINE') }),
  );
}

/**
 * Answers the app's operations on the device when it can:
 * - writes it can do locally are done locally (queued for the server);
 * - queries it can answer locally (every root field) come from the device
 *   once the first download is done;
 * - the rest go to the API; their answers are kept, and without a
 *   connection the device answers with what it has plus those answers.
 */
export const offlineExchange: Exchange =
  ({ forward }) =>
  (operations$) => {
    const shared$ = pipe(operations$, share);
    // What the device can't do itself (OFFLINE_UNSUPPORTED: a server rule, the
    // privacy PIN) goes to the API whenever there is a connection.
    const toServer = makeSubject<Operation>();

    const isLocalCandidate = (operation: Operation) =>
      operation.kind !== 'teardown' &&
      operation.kind !== 'subscription' &&
      !SYNC_OPERATIONS.has(operationName(operation)) &&
      !isOnlineOnly(operation) &&
      Boolean(offlineSync.store) &&
      offlineSync.getStatus().bootstrapped &&
      operationCoverage(textOf(operation)).local;

    const context = (
      persisted: Record<string, unknown> | null,
    ): LocalContext => ({
      store: offlineSync.store!,
      userId: offlineSync.userId!,
      locale: localLocale,
      today: todayKey(),
      now: new Date(),
      uuid: offlineSync.clock.uuid,
      persisted,
      stale: new Set(),
    });

    const runLocal = async (
      operation: Operation,
      persisted: Record<string, unknown> | null,
    ): Promise<OperationResult> => {
      try {
        const result = await executeLocal(
          textOf(operation),
          (operation.variables ?? {}) as Record<string, unknown>,
          context(persisted),
          LOCAL_ROOTS,
        );
        if (result.errors?.length) {
          const first = result.errors[0]!;
          const original =
            (first as { originalError?: unknown }).originalError ?? first;
          if (String((original as Error).message).startsWith('OFFLINE_'))
            throw original;
          return localError(operation, original);
        }
        if (operation.kind === 'mutation') offlineSync.afterLocalWrite();
        return makeResult(operation, {
          data: result.data,
          extensions: { offlineStale: result.stale },
        });
      } catch (error) {
        if (String((error as Error).message).startsWith('OFFLINE_'))
          return offlineError(operation);
        return localError(operation, error);
      }
    };

    const local$ = pipe(
      shared$,
      filter(isLocalCandidate),
      mergeMap((operation) =>
        fromPromise(
          runLocal(operation, null).then((result) => {
            if (isOffline(result) && offlineSync.getStatus().online) {
              toServer.next(operation);
              return null;
            }
            return result;
          }),
        ),
      ),
      filter((result): result is OperationResult => result !== null),
    );

    const network$ = pipe(
      merge([
        pipe(
          shared$,
          filter((operation) => !isLocalCandidate(operation)),
        ),
        toServer.source,
      ]),
      forward,
      mergeMap((result) => {
        const { operation } = result;
        const store = offlineSync.store;
        if (
          !store ||
          operation.kind !== 'query' ||
          SYNC_OPERATIONS.has(operationName(operation)) ||
          isOnlineOnly(operation)
        ) {
          return fromPromise(Promise.resolve(result));
        }
        const key = cacheKey(operation, textOf(operation));
        if (result.data && !result.error) {
          // Kept for later without a connection, unless the privacy PIN is
          // open: then it may show private text, which the phone never keeps.
          if (!privacyUnlockToken()) {
            void store
              .cacheQuery(key, result.data, new Date().toISOString())
              .catch(() => undefined);
          }
          return fromPromise(Promise.resolve(result));
        }
        if (!result.error?.networkError)
          return fromPromise(Promise.resolve(result));
        // No connection: what the device has, plus the server's last answer.
        return fromPromise(
          (async () => {
            const cached = await store.cachedQuery(key).catch(() => null);
            if (!(await store.state()).bootstrapped) {
              return cached
                ? makeResult(operation, {
                    data: cached.data,
                    extensions: { offlineStale: Object.keys(cached.data) },
                  })
                : result;
            }
            const local = await runLocal(operation, cached?.data ?? null);
            return local.error ? result : local;
          })(),
        );
      }),
    );

    return merge([local$, network$]);
  };
