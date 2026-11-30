import type { Client } from 'urql';

import type { GraphqlRunner } from '@/lib/offline/sync-service';

/** Runs a raw GraphQL string through a urql client (token, refresh) and returns its data, or throws. */
export function rawRunner(client: () => Client): GraphqlRunner {
  return async (query, variables) => {
    const isMutation = query.trimStart().startsWith('mutation');
    const result = await (isMutation
      ? client().mutation(query, variables).toPromise()
      : client().query(query, variables, { requestPolicy: 'network-only' }).toPromise());
    if (result.error) throw result.error;
    return result.data as never;
  };
}
