import {
  buildSchema,
  execute,
  parse,
  type DocumentNode,
  type GraphQLFieldResolver,
  type GraphQLSchema,
} from 'graphql';

import { API_SCHEMA_SDL } from './schema.generated';
import type { LocalStore } from './store';

/** What local resolvers know about the device and its user. */
export interface LocalContext {
  store: LocalStore;
  userId: string;
  locale: string;
  /** The user's day (YYYY-MM-DD, America/Mexico_City), for "today" rules. */
  today: string;
  now: Date;
  uuid: () => string;
  /**
   * The last answer the server gave to this operation (same variables),
   * by response key: root fields without a local resolver serve it.
   */
  persisted: Record<string, unknown> | null;
  /** Root fields answered from `persisted` (shown as "may be out of date"). */
  stale: Set<string>;
}

export type RootResolver = (
  args: Record<string, unknown>,
  ctx: LocalContext,
) => unknown;

let schema: GraphQLSchema | null = null;

/** The API's schema, built once (it is large). */
export function localSchema(): GraphQLSchema {
  schema ??= buildSchema(API_SCHEMA_SDL, { assumeValidSDL: true });
  return schema;
}

const documents = new Map<string, DocumentNode>();
function document(query: string): DocumentNode {
  let doc = documents.get(query);
  if (!doc) {
    doc = parse(query);
    documents.set(query, doc);
  }
  return doc;
}

/**
 * Answers one of the app's operations on the device: each root field from
 * its local resolver, else from the server's last answer; types resolve
 * their fields from plain objects (the mappers build them like the API).
 */
export async function executeLocal(
  query: string,
  variables: Record<string, unknown> | undefined,
  ctx: LocalContext,
  roots: { Query: Record<string, RootResolver>; Mutation: Record<string, RootResolver> },
): Promise<{ data: Record<string, unknown> | null; errors?: readonly Error[]; stale: string[] }> {
  const fieldResolver: GraphQLFieldResolver<unknown, LocalContext> = (source, args, context, info) => {
    const isRoot = info.parentType.name === 'Query' || info.parentType.name === 'Mutation';
    if (isRoot) {
      const local = roots[info.parentType.name as 'Query' | 'Mutation'][info.fieldName];
      if (local) return local(args, context);
      const key = info.path.key as string;
      if (context.persisted && key in context.persisted) {
        context.stale.add(key);
        return context.persisted[key];
      }
      throw new Error(`OFFLINE_UNAVAILABLE:${info.fieldName}`);
    }
    // Plain objects: the property, or a function on it (fields with args).
    const value = (source as Record<string, unknown> | null)?.[info.fieldName];
    return typeof value === 'function' ? (value as (a: unknown, c: unknown) => unknown)(args, context) : value;
  };
  const result = await execute({
    schema: localSchema(),
    document: document(query),
    variableValues: variables,
    contextValue: ctx,
    fieldResolver,
  });
  return {
    // Plain JSON, like a network answer (graphql-js builds null-prototype objects).
    data: result.data ? (JSON.parse(JSON.stringify(result.data)) as Record<string, unknown>) : null,
    errors: result.errors,
    stale: [...ctx.stale],
  };
}
