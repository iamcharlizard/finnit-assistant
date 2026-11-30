/**
 * Budgets and goals changed on the device, as BudgetsService and
 * GoalsService leave them; a goal's saved amount moves by deltas, so
 * contributions from two devices add up.
 */
import { opLabel, type OpLabel } from '../labels';
import { Draft, readerOf } from '../draft';
import { recordChange } from '../engine';
import type { LocalContext, RootResolver } from '../local-graphql';
import { LocalNotFoundError } from '../resolvers/debts';
import { categoryIndex, num } from '../resolvers/finance';
import { budgetCaps, budgetOfMonth, mapBudget, mapContribution, mapGoal, requireBudget, requireGoal } from '../resolvers/planning';
import { LocalRuleError } from '../resolvers/recurring';
import { dateOnly } from './finance';
import { clockOf, needs } from './recurring';

type Input = Record<string, unknown>;
type Cap = { categoryId: string; capAmount: number };

async function record(
  ctx: LocalContext,
  draft: Draft,
  change: { entity: string; kind: string; entityId: string; args: Input | null; label: OpLabel; dependsOn: unknown[]; versioned?: boolean },
) {
  await recordChange(ctx.store, clockOf(ctx), {
    entity: change.entity,
    kind: change.kind,
    entityId: change.entityId,
    args: change.args,
    base: change.versioned ? await ctx.store.getBase(change.entity, change.entityId) : null,
    effects: draft.effects,
    label: change.label,
    dependsOn: needs(...change.dependsOn),
  });
}

const monthLabel = (year: unknown, month: unknown) => `${String(month).padStart(2, '0')}/${String(year)}`;

async function putCaps(ctx: LocalContext, draft: Draft, budgetId: string, caps: Cap[]) {
  const categories = await categoryIndex(ctx);
  const now = ctx.now.toISOString();
  for (const cap of caps) {
    if (!categories.has(cap.categoryId)) throw new LocalNotFoundError('Category not found');
    const id = ctx.uuid();
    draft.put('BUDGET_CATEGORY', id, { id, budgetId, categoryId: cap.categoryId, capAmount: num(cap.capAmount), updatedAt: now, version: 1 });
  }
}

async function assertMonthFree(ctx: LocalContext, draft: Draft, year: number, month: number) {
  if (await budgetOfMonth(draft, ctx, year, month)) throw new LocalRuleError('Budget already exists for this month', 'CONFLICT');
}

async function newBudget(ctx: LocalContext, draft: Draft, fields: { year: number; month: number; currency: unknown; amountTotal: unknown }, caps: Cap[]) {
  await assertMonthFree(ctx, draft, fields.year, fields.month);
  const id = ctx.uuid();
  const now = ctx.now.toISOString();
  draft.put('Budget', id, {
    id,
    userId: ctx.userId,
    year: fields.year,
    month: fields.month,
    currency: fields.currency,
    amountTotal: fields.amountTotal === undefined || fields.amountTotal === null ? null : num(fields.amountTotal),
    createdAt: now,
    updatedAt: now,
    version: 1,
  });
  await putCaps(ctx, draft, id, caps);
  return id;
}

async function assertFreeGoalName(ctx: LocalContext, draft: Draft, name: string, goalId?: string) {
  const taken = (await draft.list('Goal', { userId: ctx.userId })).some((g) => g.id !== goalId && g.name === name);
  if (taken) throw new LocalRuleError('A goal with this name already exists', 'CONFLICT');
}

export const planningCommands: Record<string, RootResolver> = {
  async createBudget(args, ctx) {
    const input = args.input as Input;
    const draft = new Draft(ctx);
    const caps = (input.categories as Cap[] | undefined) ?? [];
    const id = await newBudget(ctx, draft, { year: num(input.year), month: num(input.month), currency: input.currency, amountTotal: input.amountTotal }, caps);
    await record(ctx, draft, {
      entity: 'Budget',
      kind: 'create',
      entityId: id,
      args: { input },
      label: opLabel('newBudget', { month: monthLabel(input.year, input.month) }),
      dependsOn: caps.map((c) => c.categoryId),
    });
    return mapBudget(readerOf(ctx), (await readerOf(ctx).get('Budget', id))!);
  },

  async createBudgetFromTemplate(args, ctx) {
    const input = args.input as Input;
    const draft = new Draft(ctx);
    const year = num(input.year);
    const month = num(input.month);
    await assertMonthFree(ctx, draft, year, month);
    const template = await draft.get('Budget', String(input.templateBudgetId));
    if (!template || template.userId !== ctx.userId) throw new LocalNotFoundError('Template budget not found');
    const caps = (await budgetCaps(draft, template.id)).map((c) => ({ categoryId: String(c.categoryId), capAmount: num(c.capAmount) }));
    const id = await newBudget(ctx, draft, { year, month, currency: template.currency, amountTotal: template.amountTotal }, caps);
    await record(ctx, draft, {
      entity: 'Budget',
      kind: 'createFromTemplate',
      entityId: id,
      args: { input },
      label: opLabel('budgetCopied', { month: monthLabel(year, month) }),
      dependsOn: [template.id],
    });
    return mapBudget(readerOf(ctx), (await readerOf(ctx).get('Budget', id))!);
  },

  async updateBudget(args, ctx) {
    const id = String(args.id);
    const input = args.input as Input;
    const draft = new Draft(ctx);
    const budget = await requireBudget(draft, ctx, id);
    const now = ctx.now.toISOString();
    draft.patch('Budget', id, {
      ...(input.amountTotal !== undefined && { amountTotal: input.amountTotal === null ? null : num(input.amountTotal) }),
      updatedAt: now,
    });
    // A list replaces the caps; an empty one removes them all.
    const caps = input.categories as Cap[] | undefined;
    if (caps) {
      for (const cap of await budgetCaps(draft, id)) draft.delete('BUDGET_CATEGORY', cap.id);
      await putCaps(ctx, draft, id, caps);
    }
    await record(ctx, draft, {
      entity: 'Budget',
      kind: 'update',
      entityId: id,
      args: { input },
      label: opLabel('budgetEdited', { month: monthLabel(budget.year, budget.month) }),
      dependsOn: [id, ...(caps ?? []).map((c) => c.categoryId)],
      versioned: true,
    });
    return mapBudget(readerOf(ctx), (await readerOf(ctx).get('Budget', id))!);
  },

  async deleteBudget(args, ctx) {
    const id = String(args.id);
    const draft = new Draft(ctx);
    const budget = await requireBudget(draft, ctx, id);
    for (const cap of await budgetCaps(draft, id)) draft.delete('BUDGET_CATEGORY', cap.id);
    draft.delete('Budget', id);
    await record(ctx, draft, {
      entity: 'Budget',
      kind: 'delete',
      entityId: id,
      args: null,
      label: opLabel('budgetDeleted', { month: monthLabel(budget.year, budget.month) }),
      dependsOn: [id],
      versioned: true,
    });
    return true;
  },

  async createGoal(args, ctx) {
    const input = args.input as Input;
    const name = typeof input.name === 'string' ? input.name : '';
    if (!name.trim()) throw new LocalRuleError('The goal needs a name');
    if (!(num(input.targetAmount) > 0)) throw new LocalRuleError('The target amount must be greater than 0');
    const draft = new Draft(ctx);
    await assertFreeGoalName(ctx, draft, name);
    const id = ctx.uuid();
    const now = ctx.now.toISOString();
    draft.put('Goal', id, {
      id,
      userId: ctx.userId,
      name,
      targetAmount: num(input.targetAmount),
      dueDate: input.dueDate ? dateOnly(input.dueDate) : null,
      currentAmount: 0,
      currency: input.currency,
      createdAt: now,
      updatedAt: now,
      version: 1,
    });
    await record(ctx, draft, { entity: 'Goal', kind: 'create', entityId: id, args: { input }, label: opLabel('newGoal', { name }), dependsOn: [] });
    return mapGoal((await readerOf(ctx).get('Goal', id))!);
  },

  async updateGoal(args, ctx) {
    const id = String(args.id);
    const input = args.input as Input;
    const draft = new Draft(ctx);
    const goal = await requireGoal(draft, ctx, id);
    if (input.targetAmount !== undefined && input.targetAmount !== null && !(num(input.targetAmount) > 0)) {
      throw new LocalRuleError('The target amount must be greater than 0');
    }
    if (input.name !== undefined && input.name !== null && !String(input.name).trim()) throw new LocalRuleError('The goal needs a name');
    if (typeof input.name === 'string') await assertFreeGoalName(ctx, draft, input.name, id);
    const set: Input = { updatedAt: ctx.now.toISOString() };
    if (input.name !== undefined) set.name = input.name;
    if (input.targetAmount !== undefined) set.targetAmount = input.targetAmount === null ? null : num(input.targetAmount);
    if (input.dueDate !== undefined) set.dueDate = input.dueDate ? dateOnly(input.dueDate) : null;
    draft.patch('Goal', id, set);
    await record(ctx, draft, {
      entity: 'Goal',
      kind: 'update',
      entityId: id,
      args: { input },
      label: opLabel('goalEdited', { name: String(set.name ?? goal.name) }),
      dependsOn: [id],
      versioned: true,
    });
    return mapGoal((await readerOf(ctx).get('Goal', id))!);
  },

  async deleteGoal(args, ctx) {
    const id = String(args.id);
    const draft = new Draft(ctx);
    const goal = await requireGoal(draft, ctx, id);
    if ((await draft.list('GoalContribution', { goalId: id })).length > 0) {
      throw new LocalRuleError('Cannot delete goal with existing contributions');
    }
    draft.delete('Goal', id);
    await record(ctx, draft, {
      entity: 'Goal',
      kind: 'delete',
      entityId: id,
      args: null,
      label: opLabel('goalDeleted', { name: String(goal.name) }),
      dependsOn: [id],
      versioned: true,
    });
    return true;
  },

  async addGoalContribution(args, ctx) {
    const input = args.input as Input;
    const amount = num(input.amount);
    if (!(amount > 0)) throw new LocalRuleError('The contribution must be greater than 0');
    const draft = new Draft(ctx);
    const goal = await requireGoal(draft, ctx, String(input.goalId));
    if (num(goal.currentAmount) >= num(goal.targetAmount)) {
      throw new LocalRuleError('Goal has already been reached', 'GOAL_ALREADY_REACHED');
    }
    const transactionId = (input.transactionId as string | undefined) ?? null;
    if (transactionId) {
      const txn = await draft.get('Transaction', transactionId);
      if (!txn || txn.userId !== ctx.userId) throw new LocalNotFoundError('Transaction not found');
    }
    const id = ctx.uuid();
    const now = ctx.now.toISOString();
    const contribution = { id, goalId: goal.id, transactionId, amount, date: dateOnly(input.date), updatedAt: now, version: 1 };
    draft.put('GoalContribution', id, contribution);
    draft.patch('Goal', goal.id, { updatedAt: now }, { currentAmount: amount });
    await record(ctx, draft, {
      entity: 'Goal',
      kind: 'addContribution',
      entityId: goal.id,
      args: { input, contributionId: id },
      label: opLabel('newContribution', { name: String(goal.name) }),
      dependsOn: [goal.id, transactionId],
    });
    return mapContribution(contribution);
  },

  async removeGoalContribution(args, ctx) {
    const id = String(args.id);
    const draft = new Draft(ctx);
    const contribution = await draft.get('GoalContribution', id);
    const goal = contribution ? await draft.get('Goal', String(contribution.goalId)) : null;
    if (!contribution || !goal || goal.userId !== ctx.userId) throw new LocalNotFoundError('Contribution not found');
    draft.delete('GoalContribution', id);
    draft.patch('Goal', goal.id, { updatedAt: ctx.now.toISOString() }, { currentAmount: -num(contribution.amount) });
    await record(ctx, draft, {
      entity: 'GoalContribution',
      kind: 'delete',
      entityId: id,
      args: null,
      label: opLabel('contributionDeleted', { name: String(goal.name) }),
      dependsOn: [id],
      versioned: true,
    });
    return true;
  },
};
