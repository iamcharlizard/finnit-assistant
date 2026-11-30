import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../services/prisma.service';
import {
  Budget,
  CreateBudgetInput,
  UpdateBudgetInput,
  BudgetUsage,
  BudgetSummary,
  BudgetAlert,
} from './dto/budget.dto';
import {
  NotFoundError,
  ConflictError,
} from '../../common/exceptions/graphql-error.exception';
import { Prisma } from '@finnit/database';
import { loadCategoryI18n } from '../categories/category-names';
import { countedInTotalsWhere } from '../categories/category-scope';
import { AppLocale, DEFAULT_LOCALE } from '../translation/locale';
import {
  claimClientId,
  clientStamp,
  withClientId,
} from '../../common/sync/versioning';

/**
 * The budget month in UTC, like the dates imported from banks and statements
 * (midnight UTC of the day) and like the monthly report: from the 1st up to,
 * not including, the 1st of the next month.
 */
export function budgetMonthRange(year: number, month: number) {
  return {
    gte: new Date(Date.UTC(year, month - 1, 1)),
    lt: new Date(Date.UTC(year, month, 1)),
  };
}

/**
 * Expenses that count against a category's cap: the category itself and its
 * subcategories (two levels below, as deep as the category tree goes), so a
 * cap on "Comida" includes "Restaurantes". Pending movements are left out
 * until confirmed, as in the monthly report.
 */
export function capSpendingWhere(
  userId: string,
  categoryId: string,
  year: number,
  month: number,
): Prisma.TransactionWhereInput {
  return {
    userId,
    type: 'expense',
    isPending: false,
    cancelledAt: null,
    txnDate: budgetMonthRange(year, month),
    AND: [
      {
        OR: [
          { categoryId },
          { category: { parentId: categoryId } },
          { category: { parent: { parentId: categoryId } } },
        ],
      },
      countedInTotalsWhere(),
    ],
  };
}

@Injectable()
export class BudgetsService {
  constructor(private readonly prisma: PrismaService) {}

  async create(
    userId: string,
    input: CreateBudgetInput,
    sync: { id?: string; clientWrittenAt?: Date } = {},
  ): Promise<Budget> {
    // A device sends the same create again after a dropped answer.
    if (
      (await claimClientId(this.prisma, 'Budget', sync.id, userId)) === 'exists'
    ) {
      return this.findById(sync.id!, userId);
    }
    // Check if budget already exists for this month/year
    const existing = await this.prisma.budget.findFirst({
      where: { userId, year: input.year, month: input.month },
    });

    if (existing) {
      throw new ConflictError('Budget already exists for this month');
    }

    const budget = await this.prisma.budget.create({
      data: {
        ...withClientId(sync.id),
        ...clientStamp(sync.clientWrittenAt),
        userId,
        year: input.year,
        month: input.month,
        currency: input.currency,
        amountTotal: input.amountTotal,
        categories: {
          create: input.categories.map((cat) => ({
            categoryId: cat.categoryId,
            capAmount: cat.capAmount,
          })),
        },
      },
      include: { categories: true },
    });

    return this.mapBudget(budget);
  }

  async findMany(userId: string): Promise<Budget[]> {
    const budgets = await this.prisma.budget.findMany({
      where: { userId },
      include: { categories: true },
      orderBy: [{ year: 'desc' }, { month: 'desc' }],
    });

    return budgets.map((budget) => this.mapBudget(budget));
  }

  async findById(id: string, userId: string): Promise<Budget> {
    const budget = await this.prisma.budget.findFirst({
      where: { id, userId },
      include: { categories: true },
    });

    if (!budget) {
      throw new NotFoundError('Budget not found');
    }

    return this.mapBudget(budget);
  }

  async getBudgetUsage(id: string, userId: string): Promise<BudgetUsage[]> {
    const budget = await this.prisma.budget.findFirst({
      where: { id, userId },
      include: { categories: true },
    });

    if (!budget) {
      throw new NotFoundError('Budget not found');
    }

    const usage: BudgetUsage[] = [];

    for (const category of budget.categories) {
      const spent = await this.prisma.transaction.aggregate({
        where: capSpendingWhere(
          userId,
          category.categoryId,
          budget.year,
          budget.month,
        ),
        _sum: { amount: true },
      });

      const spentAmount = Number(spent._sum.amount || 0);
      const budgeted = Number(category.capAmount);
      const remaining = budgeted - spentAmount;
      const percentage = budgeted > 0 ? (spentAmount / budgeted) * 100 : 0;

      usage.push({
        categoryId: category.categoryId,
        budgeted,
        spent: spentAmount,
        remaining,
        percentage: Math.round(percentage * 100) / 100,
      });
    }

    return usage;
  }

  async update(
    id: string,
    userId: string,
    input: UpdateBudgetInput,
  ): Promise<Budget> {
    const existingBudget = await this.prisma.budget.findFirst({
      where: { id, userId },
    });

    if (!existingBudget) {
      throw new NotFoundError('Budget not found');
    }

    return await this.prisma.$transaction(async (tx) => {
      // Update budget
      await tx.budget.update({
        where: { id },
        data: {
          amountTotal: input.amountTotal,
        },
      });

      // Replace the caps when a list is given; an empty list removes them all.
      if (input.categories) {
        // Delete existing category budgets
        await tx.bUDGET_CATEGORY.deleteMany({
          where: { budgetId: id },
        });

        // Create new category budgets
        await tx.bUDGET_CATEGORY.createMany({
          data: input.categories.map((cat) => ({
            budgetId: id,
            categoryId: cat.categoryId,
            capAmount: cat.capAmount,
          })),
        });
      }

      const finalBudget = await tx.budget.findUnique({
        where: { id },
        include: { categories: true },
      });

      return this.mapBudget(finalBudget!);
    });
  }

  async delete(id: string, userId: string): Promise<boolean> {
    const budget = await this.prisma.budget.findFirst({
      where: { id, userId },
    });

    if (!budget) {
      throw new NotFoundError('Budget not found');
    }

    await this.prisma.budget.delete({
      where: { id },
    });

    return true;
  }

  async getCurrentBudget(userId: string): Promise<Budget | null> {
    const now = new Date();
    const currentYear = now.getFullYear();
    const currentMonth = now.getMonth() + 1;

    const budget = await this.prisma.budget.findFirst({
      where: {
        userId,
        year: currentYear,
        month: currentMonth,
      },
      include: { categories: true },
    });

    return budget ? this.mapBudget(budget) : null;
  }

  async getBudgetSummary(
    userId: string,
    year: number,
    month: number,
  ): Promise<BudgetSummary> {
    const budget = await this.prisma.budget.findFirst({
      where: { userId, year, month },
      include: { categories: true },
    });

    if (!budget) {
      throw new NotFoundError('Budget not found');
    }

    // Calculate total budgeted amount
    const totalBudgeted = budget.categories.reduce(
      (sum, cat) => sum + Number(cat.capAmount),
      0,
    );

    // Every confirmed expense of the month, with or without a cap.
    const totalSpentResult = await this.prisma.transaction.aggregate({
      where: {
        userId,
        type: 'expense',
        isPending: false,
        cancelledAt: null,
        txnDate: budgetMonthRange(year, month),
        AND: [countedInTotalsWhere()],
      },
      _sum: { amount: true },
    });

    const totalSpent = Number(totalSpentResult._sum.amount || 0);
    const totalRemaining = totalBudgeted - totalSpent;
    const overallPercentage =
      totalBudgeted > 0 ? (totalSpent / totalBudgeted) * 100 : 0;

    // Get category-wise usage
    const categoryUsage = await this.getBudgetUsage(budget.id, userId);

    // Find categories over budget
    const categoriesOverBudget = categoryUsage.filter(
      (usage) => usage.percentage > 100,
    );

    // Find categories near budget (80-100%)
    const categoriesNearBudget = categoryUsage.filter(
      (usage) => usage.percentage >= 80 && usage.percentage <= 100,
    );

    return {
      budgetId: budget.id,
      year,
      month,
      totalBudgeted,
      totalSpent,
      totalRemaining,
      overallPercentage: Math.round(overallPercentage * 100) / 100,
      categoryCount: budget.categories.length,
      categoriesOverBudget: categoriesOverBudget.length,
      categoriesNearBudget: categoriesNearBudget.length,
      categoryUsage,
    };
  }

  async getBudgetAlerts(
    userId: string,
    locale: AppLocale = DEFAULT_LOCALE,
  ): Promise<BudgetAlert[]> {
    const now = new Date();
    const currentYear = now.getFullYear();
    const currentMonth = now.getMonth() + 1;

    const budget = await this.prisma.budget.findFirst({
      where: { userId, year: currentYear, month: currentMonth },
      include: {
        categories: {
          include: {
            category: true,
          },
        },
      },
    });

    if (!budget) {
      return [];
    }

    const alerts: BudgetAlert[] = [];
    const names = await loadCategoryI18n(
      this.prisma,
      budget.categories.map((c) => c.categoryId),
      locale,
    );

    for (const budgetCategory of budget.categories) {
      const spent = await this.prisma.transaction.aggregate({
        where: capSpendingWhere(
          userId,
          budgetCategory.categoryId,
          currentYear,
          currentMonth,
        ),
        _sum: { amount: true },
      });

      const spentAmount = Number(spent._sum.amount || 0);
      const budgeted = Number(budgetCategory.capAmount);
      const percentage = budgeted > 0 ? (spentAmount / budgeted) * 100 : 0;

      if (percentage >= 80) {
        alerts.push({
          categoryId: budgetCategory.categoryId,
          categoryName:
            names.get(budgetCategory.categoryId)?.name ??
            budgetCategory.category.name,
          budgeted,
          spent: spentAmount,
          percentage: Math.round(percentage * 100) / 100,
          severity:
            percentage >= 100 ? 'high' : percentage >= 90 ? 'medium' : 'low',
          message:
            percentage >= 100
              ? `Budget exceeded by ${spentAmount - budgeted}`
              : `${Math.round((100 - percentage) * 100) / 100}% of budget remaining`,
        });
      }
    }

    return alerts.sort((a, b) => b.percentage - a.percentage);
  }

  async checkBudgetBeforeTransaction(
    userId: string,
    categoryId: string,
    amount: number,
    transactionDate: Date,
  ): Promise<{ allowed: boolean; warning?: string }> {
    const year = transactionDate.getFullYear();
    const month = transactionDate.getMonth() + 1;

    const budgetCategory = await this.prisma.bUDGET_CATEGORY.findFirst({
      where: {
        budget: { userId, year, month },
        categoryId,
      },
      include: {
        budget: true,
        category: true,
      },
    });

    if (!budgetCategory) {
      return { allowed: true }; // No budget constraint
    }

    const startDate = new Date(year, month - 1, 1);
    const endDate = new Date(year, month, 0);

    const currentSpent = await this.prisma.transaction.aggregate({
      where: {
        userId,
        categoryId,
        type: 'expense',
        txnDate: {
          gte: startDate,
          lte: endDate,
        },
        AND: [countedInTotalsWhere()],
      },
      _sum: { amount: true },
    });

    const totalSpent = Number(currentSpent._sum.amount || 0);
    const budgeted = Number(budgetCategory.capAmount);
    const projectedSpent = totalSpent + amount;
    const projectedPercentage = (projectedSpent / budgeted) * 100;

    if (projectedPercentage > 100) {
      return {
        allowed: false,
        warning: `This transaction would exceed the budget for ${budgetCategory.category.name} by ${projectedSpent - budgeted}`,
      };
    } else if (projectedPercentage > 80) {
      return {
        allowed: true,
        warning: `This transaction will use ${Math.round(projectedPercentage * 100) / 100}% of your ${budgetCategory.category.name} budget`,
      };
    }

    return { allowed: true };
  }

  async createBudgetFromTemplate(
    userId: string,
    templateBudgetId: string,
    year: number,
    month: number,
    sync: { id?: string; clientWrittenAt?: Date } = {},
  ): Promise<Budget> {
    if (
      (await claimClientId(this.prisma, 'Budget', sync.id, userId)) === 'exists'
    ) {
      return this.findById(sync.id!, userId);
    }
    // Check if budget already exists for this month/year
    const existing = await this.prisma.budget.findFirst({
      where: { userId, year, month },
    });

    if (existing) {
      throw new ConflictError('Budget already exists for this month');
    }

    const templateBudget = await this.prisma.budget.findFirst({
      where: { id: templateBudgetId, userId },
      include: { categories: true },
    });

    if (!templateBudget) {
      throw new NotFoundError('Template budget not found');
    }

    const budget = await this.prisma.budget.create({
      data: {
        ...withClientId(sync.id),
        ...clientStamp(sync.clientWrittenAt),
        userId,
        year,
        month,
        currency: templateBudget.currency,
        amountTotal: templateBudget.amountTotal,
        categories: {
          create: templateBudget.categories.map((cat) => ({
            categoryId: cat.categoryId,
            capAmount: cat.capAmount,
          })),
        },
      },
      include: { categories: true },
    });

    return this.mapBudget(budget);
  }

  private mapBudget(
    budget: Prisma.BudgetGetPayload<{
      include: {
        categories: true;
      };
    }>,
  ): Budget {
    return {
      id: budget.id,
      version: budget.version,
      userId: budget.userId,
      year: budget.year,
      month: budget.month,
      currency: budget.currency,
      amountTotal: budget.amountTotal ? Number(budget.amountTotal) : undefined,
      createdAt: budget.createdAt,
      categories:
        budget.categories?.map(
          (cat: Prisma.BUDGET_CATEGORYGetPayload<Record<string, never>>) => ({
            id: cat.id,
            budgetId: cat.budgetId,
            categoryId: cat.categoryId,
            capAmount: Number(cat.capAmount),
          }),
        ) || [],
    };
  }
}
