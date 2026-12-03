import {
  BudgetFromTemplateInput,
  CreateBudgetInput,
  UpdateBudgetInput,
} from '../../budgets/dto/budget.dto';
import {
  checkedBy,
  input,
  required,
  restore,
  type HandlerDeps,
  type Handlers,
} from './shared';

/** Monthly budgets and their category caps. */
export function budgetHandlers({ prisma, budgets }: HandlerDeps): Handlers {
  const checked = checkedBy(prisma);
  return {
    'Budget.restore': restore(async (row, related, userId, newId, sync) =>
      budgets.create(
        userId,
        await input(CreateBudgetInput, {
          year: Number(row.year),
          month: Number(row.month),
          currency: row.currency,
          amountTotal:
            row.amountTotal === null || row.amountTotal === undefined
              ? undefined
              : Number(row.amountTotal),
          categories: (related.caps ?? []).map((c) => ({
            categoryId: c.categoryId,
            capAmount: Number(c.capAmount),
          })),
        }),
        { id: newId, clientWrittenAt: sync.clientWrittenAt },
      ),
    ),
    'Budget.create': async (userId, op, sync) =>
      budgets.create(userId, await input(CreateBudgetInput, op.args?.input), {
        id: required(op.entityId),
        clientWrittenAt: sync.clientWrittenAt,
      }),
    'Budget.createFromTemplate': async (userId, op, sync) => {
      const value = await input(BudgetFromTemplateInput, op.args?.input);
      return budgets.createBudgetFromTemplate(
        userId,
        value.templateBudgetId,
        value.year,
        value.month,
        { id: required(op.entityId), clientWrittenAt: sync.clientWrittenAt },
      );
    },
    'Budget.update': checked('Budget', async (userId, op) =>
      budgets.update(
        required(op.entityId),
        userId,
        await input(UpdateBudgetInput, op.args?.input),
      ),
    ),
    'Budget.delete': checked('Budget', (userId, op) =>
      budgets.delete(required(op.entityId), userId),
    ),
  };
}
