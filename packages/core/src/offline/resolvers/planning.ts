/**
 * Budgets, goals and the monthly report answered on the device like the
 * API answers them (BudgetsService, GoalsService, ReportsService), from the
 * rows the device keeps.
 */
import { readerOf, type Reader, type Row } from '../draft';
import type { LocalContext, RootResolver } from '../local-graphql';
import { categoryIndex, countsInTotals, movedPurchaseIds, num, type CategoryNode } from './finance';
import { LocalNotFoundError } from './debts';

const DAY_MS = 86_400_000;
const round2 = (n: number) => Math.round(n * 100) / 100;

/** The month in UTC, as the API counts it: from the 1st up to, not including, the next 1st. */
export function monthRange(year: number, month: number) {
  return {
    gte: new Date(Date.UTC(year, month - 1, 1)).toISOString(),
    lt: new Date(Date.UTC(year, month, 1)).toISOString(),
  };
}

/** The user's day at midnight UTC (the API's localToday). */
export const localToday = (ctx: Pick<LocalContext, 'today'>) => new Date(`${ctx.today}T00:00:00.000Z`);

/** Confirmed movements of a type in the month that count in totals. */
async function monthMovements(reader: Reader, ctx: LocalContext, year: number, month: number, type: string, categories: Map<string, CategoryNode>) {
  const range = monthRange(year, month);
  const moved = await movedPurchaseIds(ctx);
  return (await reader.list('Transaction', { userId: ctx.userId, type })).filter(
    (t) =>
      !t.isPending &&
      !t.cancelledAt &&
      String(t.txnDate) >= range.gte &&
      String(t.txnDate) < range.lt &&
      countsInTotals(t, categories, moved),
  );
}

const sum = (rows: Row[]) => rows.reduce((total, row) => total + num(row.amount), 0);

// ── Monthly report ───────────────────────────────────────────────────────

export async function monthlyReport(reader: Reader, ctx: LocalContext, year: number, month: number) {
  const categories = await categoryIndex(ctx);
  const [income, expenses] = await Promise.all([
    monthMovements(reader, ctx, year, month, 'income', categories),
    monthMovements(reader, ctx, year, month, 'expense', categories),
  ]);
  const totalIncome = sum(income);
  const totalExpenses = sum(expenses);
  const byCategory = new Map<string, number>();
  for (const t of expenses) {
    if (!t.categoryId) continue;
    byCategory.set(String(t.categoryId), (byCategory.get(String(t.categoryId)) ?? 0) + num(t.amount));
  }
  const accounts = (await reader.list('Account', { userId: ctx.userId })).sort((a, b) =>
    String(a.createdAt).localeCompare(String(b.createdAt)),
  );
  return {
    year,
    month,
    currency: accounts[0]?.currency ?? 'MXN',
    totalIncome,
    totalExpenses,
    netIncome: totalIncome - totalExpenses,
    categoryBreakdown: [...byCategory].map(([categoryId, amount]) => ({
      categoryId,
      categoryName: categories.get(categoryId)?.name ?? 'Unknown',
      amount,
      percentage: totalExpenses > 0 ? round2((amount / totalExpenses) * 100) : 0,
    })),
  };
}

// ── Budgets ──────────────────────────────────────────────────────────────

export async function budgetCaps(reader: Reader, budgetId: string): Promise<Row[]> {
  return reader.list('BUDGET_CATEGORY', { budgetId });
}

export async function mapBudget(reader: Reader, budget: Row) {
  return {
    id: budget.id,
    userId: budget.userId,
    year: num(budget.year),
    month: num(budget.month),
    currency: budget.currency,
    amountTotal: budget.amountTotal ? num(budget.amountTotal) : null,
    createdAt: budget.createdAt,
    categories: (await budgetCaps(reader, budget.id)).map((cap) => ({
      id: cap.id,
      budgetId: budget.id,
      categoryId: cap.categoryId,
      capAmount: num(cap.capAmount),
    })),
  };
}

export async function requireBudget(reader: Reader, ctx: LocalContext, id: string): Promise<Row> {
  const budget = await reader.get('Budget', id);
  if (!budget || budget.userId !== ctx.userId) throw new LocalNotFoundError('Budget not found');
  return budget;
}

export const budgetOfMonth = async (reader: Reader, ctx: LocalContext, year: number, month: number) =>
  (await reader.list('Budget', { userId: ctx.userId })).find((b) => num(b.year) === year && num(b.month) === month) ?? null;

/** A cap counts its category and the two levels below it. */
function underCap(categoryId: string, row: Row, categories: Map<string, CategoryNode>): boolean {
  const own = row.categoryId ? categories.get(String(row.categoryId)) : undefined;
  if (!row.categoryId) return false;
  return row.categoryId === categoryId || own?.parentId === categoryId || own?.parent?.parentId === categoryId;
}

async function usage(reader: Reader, ctx: LocalContext, budget: Row) {
  const categories = await categoryIndex(ctx);
  const expenses = await monthMovements(reader, ctx, num(budget.year), num(budget.month), 'expense', categories);
  return (await budgetCaps(reader, budget.id)).map((cap) => {
    const spent = sum(expenses.filter((t) => underCap(String(cap.categoryId), t, categories)));
    const budgeted = num(cap.capAmount);
    return {
      categoryId: cap.categoryId,
      budgeted,
      spent,
      remaining: budgeted - spent,
      percentage: budgeted > 0 ? round2((spent / budgeted) * 100) : 0,
    };
  });
}

const currentYear = (ctx: LocalContext) => Number(ctx.today.slice(0, 4));
const currentMonth = (ctx: LocalContext) => Number(ctx.today.slice(5, 7));

// ── Goals ────────────────────────────────────────────────────────────────

export function mapGoal(goal: Row) {
  return {
    id: goal.id,
    userId: goal.userId,
    name: goal.name,
    targetAmount: num(goal.targetAmount),
    dueDate: goal.dueDate ?? null,
    currentAmount: num(goal.currentAmount),
    currency: goal.currency,
    createdAt: goal.createdAt,
  };
}

export const mapContribution = (c: Row) => ({
  id: c.id,
  goalId: c.goalId,
  transactionId: c.transactionId ?? null,
  amount: num(c.amount),
  date: c.date,
});

export async function requireGoal(reader: Reader, ctx: LocalContext, id: string): Promise<Row> {
  const goal = await reader.get('Goal', id);
  if (!goal || goal.userId !== ctx.userId) throw new LocalNotFoundError('Goal not found');
  return goal;
}

/** Months of contributions averaged when no monthly amount is given. */
const PROJECTION_HISTORY_MONTHS = 3;

export const planningQueries: Record<string, RootResolver> = {
  monthlyReport: (args, ctx) => monthlyReport(readerOf(ctx), ctx, num(args.year), num(args.month)),

  async budgets(_args, ctx) {
    const reader = readerOf(ctx);
    const rows = (await reader.list('Budget', { userId: ctx.userId })).sort(
      (a, b) => num(b.year) - num(a.year) || num(b.month) - num(a.month),
    );
    return Promise.all(rows.map((b) => mapBudget(reader, b)));
  },

  async budget(args, ctx) {
    const reader = readerOf(ctx);
    return mapBudget(reader, await requireBudget(reader, ctx, String(args.id)));
  },

  async budgetUsage(args, ctx) {
    const reader = readerOf(ctx);
    return usage(reader, ctx, await requireBudget(reader, ctx, String(args.id)));
  },

  async currentBudget(_args, ctx) {
    const reader = readerOf(ctx);
    const budget = await budgetOfMonth(reader, ctx, currentYear(ctx), currentMonth(ctx));
    return budget ? mapBudget(reader, budget) : null;
  },

  async budgetSummary(args, ctx) {
    const reader = readerOf(ctx);
    const year = num(args.year);
    const month = num(args.month);
    const budget = await budgetOfMonth(reader, ctx, year, month);
    if (!budget) throw new LocalNotFoundError('Budget not found');
    const caps = await budgetCaps(reader, budget.id);
    const totalBudgeted = caps.reduce((total, cap) => total + num(cap.capAmount), 0);
    const categories = await categoryIndex(ctx);
    // Every confirmed expense of the month, with or without a cap.
    const totalSpent = sum(await monthMovements(reader, ctx, year, month, 'expense', categories));
    const categoryUsage = await usage(reader, ctx, budget);
    return {
      budgetId: budget.id,
      year,
      month,
      totalBudgeted,
      totalSpent,
      totalRemaining: totalBudgeted - totalSpent,
      overallPercentage: totalBudgeted > 0 ? round2((totalSpent / totalBudgeted) * 100) : 0,
      categoryCount: caps.length,
      categoriesOverBudget: categoryUsage.filter((u) => u.percentage > 100).length,
      categoriesNearBudget: categoryUsage.filter((u) => u.percentage >= 80 && u.percentage <= 100).length,
      categoryUsage,
    };
  },

  async budgetAlerts(_args, ctx) {
    const reader = readerOf(ctx);
    const budget = await budgetOfMonth(reader, ctx, currentYear(ctx), currentMonth(ctx));
    if (!budget) return [];
    const categories = await categoryIndex(ctx);
    return (await usage(reader, ctx, budget))
      .filter((u) => u.percentage >= 80)
      .map((u) => ({
        categoryId: u.categoryId,
        categoryName: categories.get(String(u.categoryId))?.name ?? '',
        budgeted: u.budgeted,
        spent: u.spent,
        percentage: u.percentage,
        severity: u.percentage >= 100 ? 'high' : u.percentage >= 90 ? 'medium' : 'low',
        message:
          u.percentage >= 100
            ? `Budget exceeded by ${u.spent - u.budgeted}`
            : `${Math.round((100 - u.percentage) * 100) / 100}% of budget remaining`,
      }))
      .sort((a, b) => b.percentage - a.percentage);
  },

  async goals(_args, ctx) {
    const rows = await readerOf(ctx).list('Goal', { userId: ctx.userId });
    return rows.sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt))).map(mapGoal);
  },

  async goal(args, ctx) {
    return mapGoal(await requireGoal(readerOf(ctx), ctx, String(args.id)));
  },

  async goalProgress(args, ctx) {
    const goal = await requireGoal(readerOf(ctx), ctx, String(args.id));
    const target = num(goal.targetAmount);
    const current = num(goal.currentAmount);
    return {
      goalId: goal.id,
      percentage: target > 0 ? round2((current / target) * 100) : 0,
      remaining: Math.max(0, target - current),
      daysRemaining: goal.dueDate ? Math.ceil((new Date(String(goal.dueDate)).getTime() - ctx.now.getTime()) / DAY_MS) : null,
      isCompleted: current >= target,
    };
  },

  async goalContributions(args, ctx) {
    const reader = readerOf(ctx);
    const goal = await requireGoal(reader, ctx, String(args.goalId));
    return (await reader.list('GoalContribution', { goalId: goal.id }))
      .sort((a, b) => String(b.date).localeCompare(String(a.date)))
      .map(mapContribution);
  },

  async goalProjection(args, ctx) {
    const reader = readerOf(ctx);
    const goal = await requireGoal(reader, ctx, String(args.goalId));
    let monthly = args.monthlyContribution === undefined || args.monthlyContribution === null ? null : num(args.monthlyContribution);
    if (monthly === null) {
      const since = new Date(localToday(ctx).getTime() - PROJECTION_HISTORY_MONTHS * 30 * DAY_MS).toISOString();
      const recent = (await reader.list('GoalContribution', { goalId: goal.id })).filter((c) => String(c.date) >= since);
      monthly = round2(sum(recent) / PROJECTION_HISTORY_MONTHS);
    }
    const remaining = num(goal.targetAmount) - num(goal.currentAmount);
    const base = { goalId: goal.id, monthlyContribution: monthly, monthsRemaining: null as number | null, completionDate: null as string | null };
    if (remaining <= 0) return { ...base, monthsRemaining: 0 };
    if (monthly <= 0) return base;
    const monthsRemaining = Math.ceil(remaining / monthly);
    const completion = localToday(ctx);
    completion.setUTCMonth(completion.getUTCMonth() + monthsRemaining);
    return { ...base, monthsRemaining, completionDate: completion.toISOString() };
  },

  async goalRecommendations(args, ctx) {
    const reader = readerOf(ctx);
    let goals = await reader.list('Goal', { userId: ctx.userId });
    if (args.goalId) {
      goals = goals.filter((g) => g.id === args.goalId);
      if (goals.length === 0) throw new LocalNotFoundError('Goal not found');
    }
    if (goals.length === 0) {
      return { totalGoalsAmount: 0, totalSavedAmount: 0, averageProgress: 0, recommendedMonthlyContribution: 0, goalsDueSoon: [], goalsAtRisk: [] };
    }
    let totalGoalsAmount = 0;
    let totalSavedAmount = 0;
    let totalProgress = 0;
    const goalsDueSoon: ReturnType<typeof mapGoal>[] = [];
    const goalsAtRisk: ReturnType<typeof mapGoal>[] = [];
    const now = ctx.now.getTime();
    const in30Days = now + 30 * DAY_MS;
    for (const goal of goals) {
      const target = num(goal.targetAmount);
      const current = num(goal.currentAmount);
      const progress = target > 0 ? (current / target) * 100 : 0;
      totalGoalsAmount += target;
      totalSavedAmount += current;
      totalProgress += progress;
      const due = goal.dueDate ? new Date(String(goal.dueDate)).getTime() : null;
      if (due !== null && due <= in30Days && current < target) goalsDueSoon.push(mapGoal(goal));
      if (due !== null && progress < 50) {
        const daysRemaining = Math.ceil((due - now) / DAY_MS);
        if (daysRemaining <= 60 && daysRemaining > 0) goalsAtRisk.push(mapGoal(goal));
      }
    }
    return {
      totalGoalsAmount,
      totalSavedAmount,
      averageProgress: round2(totalProgress / goals.length),
      recommendedMonthlyContribution: Math.max(0, (totalGoalsAmount - totalSavedAmount) / 12),
      goalsDueSoon,
      goalsAtRisk,
    };
  },
};
