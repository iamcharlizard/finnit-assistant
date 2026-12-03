import {
  CreateGoalContributionInput,
  CreateGoalInput,
  UpdateGoalInput,
} from '../../goals/dto/goal.dto';
import {
  checkedBy,
  input,
  optionalId,
  required,
  restore,
  text,
  type HandlerDeps,
  type Handlers,
} from './shared';

/** Savings goals and their contributions. */
export function goalHandlers({ prisma, goals }: HandlerDeps): Handlers {
  const checked = checkedBy(prisma);
  return {
    'Goal.restore': restore(async (row, _related, userId, newId, sync) => {
      // Restored already (a resend): its saved amount came back then.
      const existing = await prisma.goal.findFirst({
        where: { id: newId, userId },
        select: { id: true },
      });
      if (existing) return existing;
      const goal = await goals.create(
        userId,
        await input(CreateGoalInput, {
          name: row.name,
          targetAmount: Number(row.targetAmount),
          dueDate: row.dueDate ? text(row.dueDate) : undefined,
          currency: row.currency,
        }),
        { id: newId, clientWrittenAt: sync.clientWrittenAt },
      );
      // What it had saved comes back as one contribution.
      const saved = Number(row.currentAmount ?? 0);
      // A reached goal comes back reached (a contribution may reach the target).
      if (saved > 0) {
        await goals.addContribution(
          userId,
          await input(CreateGoalContributionInput, {
            goalId: goal.id,
            amount: saved,
            date: new Date().toISOString(),
          }),
        );
      }
      return goal;
    }),
    'GoalContribution.restore': restore(async (row, _related, userId, newId) =>
      goals.addContribution(
        userId,
        await input(CreateGoalContributionInput, {
          goalId: row.goalId,
          transactionId: row.transactionId ?? undefined,
          amount: Number(row.amount),
          date: String(row.date),
        }),
        { contributionId: newId },
      ),
    ),
    'Goal.create': async (userId, op, sync) =>
      goals.create(userId, await input(CreateGoalInput, op.args?.input), {
        id: required(op.entityId),
        clientWrittenAt: sync.clientWrittenAt,
      }),
    'Goal.update': checked('Goal', async (userId, op) =>
      goals.update(
        required(op.entityId),
        userId,
        await input(UpdateGoalInput, op.args?.input),
      ),
    ),
    'Goal.delete': checked('Goal', (userId, op) =>
      goals.delete(required(op.entityId), userId),
    ),
    'Goal.addContribution': async (userId, op) =>
      goals.addContribution(
        userId,
        await input(CreateGoalContributionInput, op.args?.input),
        {
          contributionId: optionalId(op.args?.contributionId),
        },
      ),
    'GoalContribution.delete': checked('GoalContribution', (userId, op) =>
      goals.removeContribution(required(op.entityId), userId),
    ),
  };
}
