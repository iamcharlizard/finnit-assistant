import { parse, type OperationDefinitionNode } from 'graphql';

import { financeCommands } from './commands/finance';
import type { RootResolver } from './local-graphql';
import { financeQueries } from './resolvers/finance';

/** Every root field the device answers itself, by operation type. */
export const LOCAL_ROOTS: { Query: Record<string, RootResolver>; Mutation: Record<string, RootResolver> } = {
  Query: { ...financeQueries },
  Mutation: { ...financeCommands },
};

const coverage = new Map<string, { kind: 'query' | 'mutation' | 'subscription'; local: boolean; fields: string[] }>();

/**
 * Whether an operation can run on the device: every root field it asks for
 * has a local resolver (queries) or command (mutations).
 */
export function operationCoverage(query: string) {
  let found = coverage.get(query);
  if (!found) {
    const op = parse(query).definitions.find((d): d is OperationDefinitionNode => d.kind === 'OperationDefinition');
    const kind = op?.operation ?? 'query';
    const roots = kind === 'mutation' ? LOCAL_ROOTS.Mutation : LOCAL_ROOTS.Query;
    const fields = (op?.selectionSet.selections ?? []).flatMap((s) => (s.kind === 'Field' ? [s.name.value] : []));
    found = { kind, fields, local: fields.length > 0 && fields.every((f) => f === '__typename' || f in roots) };
    coverage.set(query, found);
  }
  return found;
}
