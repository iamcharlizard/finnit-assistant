// Used only by SyncPushService: never import this from another module.
import { accountHandlers } from './account.handler';
import { budgetHandlers } from './budget.handler';
import { categoryHandlers } from './category.handler';
import { contactHandlers } from './contact.handler';
import { debtChargeHandlers } from './debt-charge.handler';
import { debtHandlers } from './debt.handler';
import { goalHandlers } from './goal.handler';
import { merchantAliasHandlers } from './merchant-alias.handler';
import { recurringHandlers } from './recurring.handler';
import type { HandlerDeps, Handlers } from './shared';
import { transactionHandlers } from './transaction.handler';
import { transferHandlers } from './transfer.handler';

export type { Handler, HandlerDeps, Handlers } from './shared';

/** Every change a device can push, keyed `<Entity>.<kind>`. */
export function buildHandlers(deps: HandlerDeps): Handlers {
  return {
    ...transactionHandlers(deps),
    ...transferHandlers(deps),
    ...accountHandlers(deps),
    ...categoryHandlers(deps),
    ...recurringHandlers(deps),
    ...debtHandlers(deps),
    ...debtChargeHandlers(deps),
    ...budgetHandlers(deps),
    ...goalHandlers(deps),
    ...contactHandlers(deps),
    ...merchantAliasHandlers(deps),
  };
}
