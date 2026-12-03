import {
  CreateAccountInput,
  CreditCardTermsInput,
  UpdateAccountInput,
} from '../../accounts/dto/account.dto';
import {
  checkedBy,
  input,
  optionalId,
  required,
  restore,
  type HandlerDeps,
  type Handlers,
} from './shared';

/** Accounts and a credit card's terms. */
export function accountHandlers({ prisma, accounts }: HandlerDeps): Handlers {
  const checked = checkedBy(prisma);
  return {
    'Account.restore': restore(async (row, _related, userId, newId, sync) =>
      accounts.create(
        userId,
        await input(CreateAccountInput, {
          type: row.type,
          name: row.name,
          currency: row.currency,
          initialBalance: Number(row.balanceCurrent ?? 0),
          ...(row.metadata && typeof row.metadata === 'object'
            ? { metadata: row.metadata }
            : {}),
        }),
        { id: newId, clientWrittenAt: sync.clientWrittenAt },
      ),
    ),
    'Account.create': async (userId, op, sync) =>
      accounts.create(userId, await input(CreateAccountInput, op.args?.input), {
        id: required(op.entityId),
        openingTxnId: optionalId(op.args?.openingTxnId),
        clientWrittenAt: sync.clientWrittenAt,
      }),
    'Account.update': async (userId, op, sync) =>
      accounts.update(
        required(op.entityId),
        userId,
        await input(UpdateAccountInput, op.args?.input),
        sync,
      ),
    'CreditCardTerms.set': checked('CreditCardTerms', async (userId, op) =>
      accounts.setCreditCardTerms(
        required(op.entityId),
        userId,
        await input(CreditCardTermsInput, op.args?.input),
      ),
    ),
    'CreditCardTerms.remove': checked('CreditCardTerms', (userId, op) =>
      accounts.removeCreditCardTerms(required(op.entityId), userId),
    ),
    'Account.delete': (userId, op, sync) =>
      accounts.delete(required(op.entityId), userId, sync),
  };
}
