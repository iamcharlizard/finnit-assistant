import { parse, type OperationDefinitionNode } from 'graphql';

import { catalogCommands } from './commands/catalog';
import { debtCommands } from './commands/debts';
import { lenderCommands } from './commands/lender';
import { financeCommands } from './commands/finance';
import { planningCommands } from './commands/planning';
import { recurringCommands } from './commands/recurring';
import { suggestionCommands } from './commands/suggestions';
import type { RootResolver } from './local-graphql';
import { catalogQueries } from './resolvers/catalog';
import { debtQueries } from './resolvers/debts';
import { lenderQueries } from './resolvers/lender';
import { financeQueries } from './resolvers/finance';
import { planningQueries } from './resolvers/planning';
import { recurringQueries } from './resolvers/recurring';
import { reportQueries } from './resolvers/reports';
import { cardQueries } from './resolvers/cards';
import { candidateQueries } from './resolvers/candidates';
import { suggestionQueries } from './resolvers/suggestions';
import { entrySuggestionQueries } from './resolvers/entry-suggestion';
import { installmentsReversalQueries } from './resolvers/installments-reversal';

/** Every root field the device answers itself, by operation type. */
export const LOCAL_ROOTS: { Query: Record<string, RootResolver>; Mutation: Record<string, RootResolver> } = {
  Query: { ...financeQueries, ...recurringQueries, ...debtQueries, ...lenderQueries, ...planningQueries, ...catalogQueries, ...reportQueries, ...cardQueries, ...suggestionQueries, ...candidateQueries, ...entrySuggestionQueries, ...installmentsReversalQueries },
  Mutation: { ...financeCommands, ...recurringCommands, ...debtCommands, ...lenderCommands, ...planningCommands, ...catalogCommands, ...suggestionCommands },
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
