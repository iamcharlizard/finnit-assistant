import { ValidationError } from '../../../common/exceptions/graphql-error.exception';
import { ResolveTransferSuggestionInput } from '../../transfers/dto/transfer-suggestion.dto';
import { CreateTransferInput } from '../../transfers/dto/transfer.dto';
import {
  input,
  optionalId,
  required,
  restore,
  type HandlerDeps,
  type Handlers,
} from './shared';

/** Transfers between the user's accounts and the suggestions to make one. */
export function transferHandlers({
  prisma,
  transfers,
  suggestions,
}: HandlerDeps): Handlers {
  return {
    'Transfer.restore': restore(async (row, related, userId, newId, sync) => {
      const from = related.from;
      const to = related.to;
      if (!from || !to)
        throw new ValidationError("The transfer's sides aren't on this device");
      return transfers.create(
        userId,
        await input(CreateTransferInput, {
          fromAccountId: from.accountId,
          toAccountId: to.accountId,
          amount: Number(row.amount ?? from.amount),
          description: from.description ?? undefined,
          txnDate: String(from.txnDate),
        }),
        { id: newId, clientWrittenAt: sync.clientWrittenAt },
      );
    }),
    'Transfer.create': async (userId, op, sync) =>
      transfers.create(
        userId,
        await input(CreateTransferInput, op.args?.input),
        {
          id: required(op.entityId),
          fromTxnId: optionalId(op.args?.fromTxnId),
          toTxnId: optionalId(op.args?.toTxnId),
          clientWrittenAt: sync.clientWrittenAt,
        },
      ),
    'Transfer.delete': (userId, op, sync) =>
      transfers.delete(userId, required(op.entityId), sync),
    'TransferSuggestion.resolve': async (userId, op) => {
      const id = required(op.entityId);
      // Reviewed meanwhile (another device): the device wanted it reviewed too.
      const current = await prisma.transferSuggestion.findFirst({
        where: { id, userId },
        select: { status: true },
      });
      if (current && current.status !== 'pending') return true;
      return suggestions.resolve(
        userId,
        id,
        await input(ResolveTransferSuggestionInput, op.args?.input),
      );
    },
  };
}
