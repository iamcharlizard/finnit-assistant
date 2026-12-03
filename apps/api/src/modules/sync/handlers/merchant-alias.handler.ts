import { ValidationError } from '../../../common/exceptions/graphql-error.exception';
import { MerchantAliasInput } from '../../categorization/dto/merchant-alias.dto';
import {
  checkedBy,
  input,
  required,
  restore,
  type HandlerDeps,
  type Handlers,
} from './shared';

/** Automatic names (merchant aliases) and merchant rules. */
export function merchantAliasHandlers({
  prisma,
  aliases,
  rules,
}: HandlerDeps): Handlers {
  const checked = checkedBy(prisma);
  return {
    'MerchantAlias.restore': restore(
      async (row, _related, userId, newId, sync) => {
        if (typeof row.pattern !== 'string' || !row.pattern) {
          throw new ValidationError(
            "A private rule's text isn't on this device: create it again",
          );
        }
        return aliases.create(
          userId,
          await input(MerchantAliasInput, {
            matchType: row.matchType,
            pattern: row.pattern,
            displayName: row.displayName,
            categoryId: row.categoryId ?? null,
            isPrivate: Boolean(row.isPrivate),
            priority: Number(row.priority ?? 0),
            active: row.active === undefined ? true : Boolean(row.active),
            transferAccountId: row.transferAccountId ?? null,
            direction: row.direction ?? null,
          }),
          { id: newId, clientWrittenAt: sync.clientWrittenAt },
        );
      },
    ),
    'MerchantAlias.create': async (userId, op, sync) =>
      aliases.create(userId, await input(MerchantAliasInput, op.args?.input), {
        id: required(op.entityId),
        clientWrittenAt: sync.clientWrittenAt,
      }),
    'MerchantAlias.update': checked('MerchantAlias', async (userId, op) =>
      aliases.update(
        userId,
        required(op.entityId),
        await input(MerchantAliasInput, op.args?.input),
      ),
    ),
    'MerchantAlias.delete': checked('MerchantAlias', (userId, op) =>
      aliases.delete(userId, required(op.entityId)),
    ),
    'MerchantRule.delete': checked('MerchantRule', (userId, op) =>
      rules.delete(userId, required(op.entityId)),
    ),
  };
}
