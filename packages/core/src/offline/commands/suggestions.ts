/**
 * Reviewing a transfer suggestion on the device: "No es transferencia" and
 * "Le pagué a alguien" show at once; "Fue a mi cuenta" hides the suggestion
 * and the server turns the movement into a transfer when it syncs (its
 * rules: matching the other side, moving balances).
 */
import { opLabel } from '../labels';
import { Draft } from '../draft';
import { recordChange } from '../engine';
import type { RootResolver } from '../local-graphql';
import { LocalNotFoundError } from '../resolvers/debts';
import { categoryIndex } from '../resolvers/finance';
import { LocalRuleError } from '../resolvers/recurring';
import { clockOf, needs } from './recurring';

type Input = Record<string, unknown>;

export const suggestionCommands: Record<string, RootResolver> = {
  async resolveTransferSuggestion(args, ctx) {
    const id = String(args.id);
    const input = args.input as Input;
    const draft = new Draft(ctx);
    const suggestion = await draft.get('TransferSuggestion', id);
    if (!suggestion || suggestion.userId !== ctx.userId) throw new LocalNotFoundError('Suggestion not found');
    if (suggestion.status !== 'pending') throw new LocalRuleError('This suggestion was already reviewed');
    const movementId = String(suggestion.transactionId);
    const now = ctx.now.toISOString();
    let label = opLabel('suggestionDismissed');

    if (input.action === 'to_account') {
      const accountId = (input.accountId as string | undefined) ?? (suggestion.counterpartAccountId as string | null);
      if (!accountId) throw new LocalRuleError('Choose the account it went to');
      const account = await draft.get('Account', accountId);
      if (!account || account.userId !== ctx.userId) throw new LocalNotFoundError('Account not found');
      draft.patch('TransferSuggestion', id, { status: 'accepted', updatedAt: now });
      label = opLabel('suggestionToAccount', { name: String(account.name) }, true);
    } else if (input.action === 'to_someone') {
      const description = typeof input.description === 'string' ? input.description.trim() || null : null;
      const categoryId = (input.categoryId as string | undefined) || null;
      if (categoryId && !(await categoryIndex(ctx)).has(categoryId)) throw new LocalNotFoundError('Category not found');
      draft.patch('Transaction', movementId, {
        ...(description && { aliasName: description }),
        ...(categoryId && { categoryId, categorySource: 'manual', suggestedCategoryId: null, suggestedBy: null }),
        updatedAt: now,
      });
      draft.patch('TransferSuggestion', id, { status: 'dismissed', updatedAt: now });
      label = description ? opLabel('suggestionToSomeone', { name: description }) : opLabel('suggestionToSomeoneElse');
    } else {
      draft.patch('TransferSuggestion', id, { status: 'dismissed', updatedAt: now });
    }

    await recordChange(ctx.store, clockOf(ctx), {
      entity: 'TransferSuggestion',
      kind: 'resolve',
      entityId: id,
      args: { input },
      base: null,
      effects: draft.effects,
      label,
      dependsOn: needs(id, movementId, input.accountId, input.categoryId),
    });
    return true;
  },
};
