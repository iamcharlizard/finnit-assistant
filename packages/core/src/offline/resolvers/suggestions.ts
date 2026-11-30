/**
 * Bank movements that look like transfers between the user's accounts
 * (TransferSuggestion rows, made by the server after a bank sync),
 * answered on the device like TransferSuggestionsService.list.
 */
import { readerOf, type Row } from '../draft';
import type { LocalContext, RootResolver } from '../local-graphql';
import { connection, mapMovement, movementCaches } from './finance';

/** The longest run of words without digits: a rule's pattern ("SPEI ENVIADO"). */
export function aliasPatternFor(text: string | null | undefined): string {
  const runs: string[][] = [[]];
  for (const word of (text ?? '').trim().split(/\s+/)) {
    if (!word) continue;
    if (/\d/.test(word)) runs.push([]);
    else runs[runs.length - 1]!.push(word);
  }
  const longest = runs.reduce((best, run) => (run.join(' ').length > best.join(' ').length ? run : best), [] as string[]);
  return longest.join(' ').slice(0, 200);
}

export async function pendingSuggestions(ctx: LocalContext): Promise<Row[]> {
  return (await readerOf(ctx).list('TransferSuggestion', { userId: ctx.userId, status: 'pending' })).sort(
    (a, b) => String(b.createdAt).localeCompare(String(a.createdAt)) || b.id.localeCompare(a.id),
  );
}

export const suggestionQueries: Record<string, RootResolver> = {
  async transferSuggestions(args, ctx) {
    const reader = readerOf(ctx);
    const caches = await movementCaches(ctx);
    const nodes = [];
    for (const row of await pendingSuggestions(ctx)) {
      const transaction = await reader.get('Transaction', String(row.transactionId));
      if (!transaction) continue;
      const counterpart = row.counterpartTransactionId ? await reader.get('Transaction', String(row.counterpartTransactionId)) : null;
      const alias = transaction.aliasId ? caches.aliases.get(String(transaction.aliasId)) : undefined;
      const text = (transaction.merchantName as string | null) ?? (transaction.description as string | null);
      nodes.push({
        id: row.id,
        reason: row.reason,
        transaction: mapMovement(transaction, caches),
        counterpartTransaction: counterpart ? mapMovement(counterpart, caches) : null,
        counterpartAccountId: row.counterpartAccountId ?? null,
        // A protected rule's movement doesn't give its bank text away.
        suggestedPattern: alias?.isProtected ? '' : aliasPatternFor(text) || (text ?? '').trim().slice(0, 200),
        createdAt: row.createdAt,
      });
    }
    return connection(nodes, args, 200);
  },
};
