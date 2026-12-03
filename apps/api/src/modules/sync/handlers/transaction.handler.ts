import { ValidationError } from '../../../common/exceptions/graphql-error.exception';
import { TransactionAliasInput } from '../../categorization/dto/merchant-alias.dto';
import {
  CreateTransactionInput,
  UpdateTransactionInput,
} from '../../transactions/dto/transaction.dto';
import {
  checkedBy,
  input,
  required,
  restore,
  type HandlerDeps,
  type Handlers,
} from './shared';

/** Movements (expenses and incomes): create, edit, delete, name, restore. */
export function transactionHandlers({
  prisma,
  transactions,
  duplicates,
}: HandlerDeps): Handlers {
  const checked = checkedBy(prisma);
  return {
    'Transaction.restore': restore(
      async (row, _related, userId, newId, sync) => {
        if (row.type !== 'expense' && row.type !== 'income') {
          throw new ValidationError(
            'Only an expense or an income comes back on its own; restore its transfer instead',
          );
        }
        const created = await transactions.create(
          userId,
          await input(CreateTransactionInput, {
            accountId: row.accountId,
            categoryId: row.categoryId ?? undefined,
            type: row.type,
            amount: Number(row.amount),
            currency: row.currency,
            txnDate: String(row.txnDate),
            description: row.description ?? undefined,
            merchantName: row.merchantName ?? undefined,
            isPending: Boolean(row.isPending),
          }),
          { id: newId, clientWrittenAt: sync.clientWrittenAt },
        );
        if (typeof row.notes === 'string' && row.notes) {
          await transactions.update(
            created.id,
            userId,
            await input(UpdateTransactionInput, { notes: row.notes }),
          );
        }
        if (typeof row.aliasName === 'string' && row.aliasName) {
          await transactions.setAlias(
            created.id,
            userId,
            await input(TransactionAliasInput, {
              displayName: row.aliasName,
            }),
          );
        }
        return created;
      },
    ),
    'Transaction.create': async (userId, op, sync) => {
      const created = await transactions.create(
        userId,
        await input(CreateTransactionInput, op.args?.input),
        { id: required(op.entityId), clientWrittenAt: sync.clientWrittenAt },
      );
      await duplicates.detect(userId, [created.id]);
      return created;
    },
    'Transaction.update': async (userId, op, sync) =>
      transactions.update(
        required(op.entityId),
        userId,
        await input(UpdateTransactionInput, op.args?.input),
        sync,
      ),
    'Transaction.delete': (userId, op, sync) =>
      transactions.delete(required(op.entityId), userId, sync),
    'Transaction.setAlias': checked('Transaction', async (userId, op) =>
      transactions.setAlias(
        required(op.entityId),
        userId,
        await input(TransactionAliasInput, op.args?.input),
      ),
    ),
  };
}
