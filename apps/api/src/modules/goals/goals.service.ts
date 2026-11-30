import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../services/prisma.service';
import {
  Goal,
  CreateGoalInput,
  UpdateGoalInput,
  GoalProgress,
  CreateGoalContributionInput,
  GoalContribution,
  GoalProjection,
  GoalRecommendations,
} from './dto/goal.dto';
import {
  ConflictError,
  NotFoundError,
  ValidationError,
  GoalAlreadyReachedError,
} from '../../common/exceptions/graphql-error.exception';
import { Prisma } from '@finnit/database';
import {
  addDays,
  localToday,
  toLocalDateOnly,
} from '../../common/utils/local-date.util';
import {
  claimClientId,
  clientStamp,
  withClientId,
} from '../../common/sync/versioning';

/** A repeated name hits the (userId, name) unique index. */
function rethrowDuplicateName(error: unknown): never {
  if (
    error instanceof Prisma.PrismaClientKnownRequestError &&
    error.code === 'P2002'
  ) {
    throw new ConflictError('A goal with this name already exists');
  }
  throw error;
}

/** Months of contributions averaged when no monthly amount is given. */
const PROJECTION_HISTORY_MONTHS = 3;

@Injectable()
export class GoalsService {
  constructor(private readonly prisma: PrismaService) {}

  async create(
    userId: string,
    input: CreateGoalInput,
    sync: { id?: string; clientWrittenAt?: Date } = {},
  ): Promise<Goal> {
    // A device sends the same create again after a dropped answer.
    if (
      (await claimClientId(this.prisma, 'Goal', sync.id, userId)) === 'exists'
    ) {
      return this.findById(sync.id!, userId);
    }
    // Enforced here: no ValidationPipe runs the DTO's decorators.
    if (!input.name?.trim()) {
      throw new ValidationError('The goal needs a name');
    }
    if (!(input.targetAmount > 0)) {
      throw new ValidationError('The target amount must be greater than 0');
    }

    const goal = await this.prisma.goal
      .create({
        data: {
          ...withClientId(sync.id),
          ...clientStamp(sync.clientWrittenAt),
          userId,
          name: input.name,
          targetAmount: input.targetAmount,
          dueDate: input.dueDate ? toLocalDateOnly(input.dueDate) : undefined,
          currency: input.currency,
        },
      })
      .catch(rethrowDuplicateName);

    return this.mapGoal(goal);
  }

  async findMany(userId: string): Promise<Goal[]> {
    const goals = await this.prisma.goal.findMany({
      where: { userId },
      orderBy: { createdAt: 'desc' },
    });

    return goals.map((goal) => this.mapGoal(goal));
  }

  async findById(id: string, userId: string): Promise<Goal> {
    const goal = await this.prisma.goal.findFirst({
      where: { id, userId },
    });

    if (!goal) {
      throw new NotFoundError('Goal not found');
    }

    return this.mapGoal(goal);
  }

  async getProgress(id: string, userId: string): Promise<GoalProgress> {
    const goal = await this.prisma.goal.findFirst({
      where: { id, userId },
    });

    if (!goal) {
      throw new NotFoundError('Goal not found');
    }

    const targetAmount = Number(goal.targetAmount);
    const currentAmount = Number(goal.currentAmount);
    const percentage =
      targetAmount > 0 ? (currentAmount / targetAmount) * 100 : 0;
    const remaining = targetAmount - currentAmount;

    let daysRemaining: number | undefined = undefined;
    if (goal.dueDate) {
      const now = new Date();
      const dueDate = new Date(goal.dueDate);
      const diffTime = dueDate.getTime() - now.getTime();
      daysRemaining = Math.ceil(diffTime / (1000 * 60 * 60 * 24));
    }

    return {
      goalId: goal.id,
      percentage: Math.round(percentage * 100) / 100,
      remaining: Math.max(0, remaining),
      daysRemaining,
      isCompleted: currentAmount >= targetAmount,
    };
  }

  async update(
    id: string,
    userId: string,
    input: UpdateGoalInput,
  ): Promise<Goal> {
    const existingGoal = await this.prisma.goal.findFirst({
      where: { id, userId },
    });

    if (!existingGoal) {
      throw new NotFoundError('Goal not found');
    }

    // Enforced here: no ValidationPipe runs the DTO's decorators.
    if (input.targetAmount != null && !(input.targetAmount > 0)) {
      throw new ValidationError('The target amount must be greater than 0');
    }
    if (input.name != null && !input.name.trim()) {
      throw new ValidationError('The goal needs a name');
    }

    const updatedGoal = await this.prisma.goal
      .update({
        where: { id },
        data: {
          ...input,
          ...(input.dueDate && { dueDate: toLocalDateOnly(input.dueDate) }),
        },
      })
      .catch(rethrowDuplicateName);

    return this.mapGoal(updatedGoal);
  }

  async delete(id: string, userId: string): Promise<boolean> {
    const goal = await this.prisma.goal.findFirst({
      where: { id, userId },
      include: { contributions: true },
    });

    if (!goal) {
      throw new NotFoundError('Goal not found');
    }

    if (goal.contributions.length > 0) {
      throw new ValidationError(
        'Cannot delete goal with existing contributions',
      );
    }

    await this.prisma.goal.delete({
      where: { id },
    });

    return true;
  }

  async addContribution(
    userId: string,
    input: CreateGoalContributionInput,
    /** Chosen by the device (offline). */
    ids: { contributionId?: string } = {},
  ): Promise<GoalContribution> {
    // A retried push: the contribution was already added.
    if (
      (await claimClientId(
        this.prisma,
        'GoalContribution',
        ids.contributionId,
        userId,
        `SELECT g."userId" AS owner FROM "GoalContribution" c JOIN "Goal" g ON g."id" = c."goalId" WHERE c."id" = $1`,
      )) === 'exists'
    ) {
      return this.mapGoalContribution(
        await this.prisma.goalContribution.findUniqueOrThrow({
          where: { id: ids.contributionId },
        }),
      );
    }
    if (!(input.amount > 0)) {
      throw new ValidationError('The contribution must be greater than 0');
    }

    const goal = await this.prisma.goal.findFirst({
      where: { id: input.goalId, userId },
    });

    if (!goal) {
      throw new NotFoundError('Goal not found');
    }

    // Check if goal is already completed
    if (Number(goal.currentAmount) >= Number(goal.targetAmount)) {
      throw new GoalAlreadyReachedError();
    }

    // Validate transaction if provided
    if (input.transactionId) {
      const transaction = await this.prisma.transaction.findFirst({
        where: { id: input.transactionId, userId },
      });

      if (!transaction) {
        throw new NotFoundError('Transaction not found');
      }
    }

    return await this.prisma.$transaction(async (tx) => {
      // Create contribution
      const contribution = await tx.goalContribution.create({
        data: {
          ...withClientId(ids.contributionId),
          goalId: input.goalId,
          transactionId: input.transactionId,
          amount: input.amount,
          date: toLocalDateOnly(input.date),
        },
      });

      // Update goal current amount
      await tx.goal.update({
        where: { id: input.goalId },
        data: {
          currentAmount: {
            increment: input.amount,
          },
        },
      });

      return this.mapGoalContribution(contribution);
    });
  }

  async getContributions(
    goalId: string,
    userId: string,
  ): Promise<GoalContribution[]> {
    const goal = await this.prisma.goal.findFirst({
      where: { id: goalId, userId },
    });

    if (!goal) {
      throw new NotFoundError('Goal not found');
    }

    const contributions = await this.prisma.goalContribution.findMany({
      where: { goalId },
      orderBy: { date: 'desc' },
    });

    return contributions.map((contribution) =>
      this.mapGoalContribution(contribution),
    );
  }

  async removeContribution(
    contributionId: string,
    userId: string,
  ): Promise<boolean> {
    const contribution = await this.prisma.goalContribution.findFirst({
      where: {
        id: contributionId,
        goal: { userId },
      },
      include: { goal: true },
    });

    if (!contribution) {
      throw new NotFoundError('Contribution not found');
    }

    return await this.prisma.$transaction(async (tx) => {
      // Remove contribution
      await tx.goalContribution.delete({
        where: { id: contributionId },
      });

      // Update goal current amount
      await tx.goal.update({
        where: { id: contribution.goalId },
        data: {
          currentAmount: {
            decrement: contribution.amount,
          },
        },
      });

      return true;
    });
  }

  /**
   * When the goal would be reached saving `monthlyContribution` a month. If
   * no amount is given, uses the average of the last 3 months of
   * contributions.
   */
  async getGoalProjection(
    goalId: string,
    userId: string,
    monthlyContribution?: number,
  ): Promise<GoalProjection> {
    const goal = await this.prisma.goal.findFirst({
      where: { id: goalId, userId },
    });

    if (!goal) {
      throw new NotFoundError('Goal not found');
    }

    let monthly = monthlyContribution;
    if (monthly === undefined || monthly === null) {
      const since = addDays(localToday(), -PROJECTION_HISTORY_MONTHS * 30);
      const recent = await this.prisma.goalContribution.aggregate({
        where: { goalId, date: { gte: since } },
        _sum: { amount: true },
      });
      monthly =
        Math.round(
          (Number(recent._sum.amount ?? 0) / PROJECTION_HISTORY_MONTHS) * 100,
        ) / 100;
    }

    const currentAmount = Number(goal.currentAmount);
    const targetAmount = Number(goal.targetAmount);
    const remaining = targetAmount - currentAmount;
    const base = { goalId: goal.id, monthlyContribution: monthly };

    if (remaining <= 0) {
      return { ...base, monthsRemaining: 0 };
    }

    if (monthly <= 0) {
      return base;
    }

    const monthsRemaining = Math.ceil(remaining / monthly);
    const completionDate = localToday();
    completionDate.setUTCMonth(completionDate.getUTCMonth() + monthsRemaining);

    return { ...base, completionDate, monthsRemaining };
  }

  /** Recommendations over all the user's goals, or only `goalId`. */
  async getGoalRecommendations(
    userId: string,
    goalId?: string,
  ): Promise<GoalRecommendations> {
    const goals = await this.prisma.goal.findMany({
      where: { userId, ...(goalId && { id: goalId }) },
    });

    if (goalId && goals.length === 0) {
      throw new NotFoundError('Goal not found');
    }

    if (goals.length === 0) {
      return {
        totalGoalsAmount: 0,
        totalSavedAmount: 0,
        averageProgress: 0,
        recommendedMonthlyContribution: 0,
        goalsDueSoon: [],
        goalsAtRisk: [],
      };
    }

    let totalGoalsAmount = 0;
    let totalSavedAmount = 0;
    let totalProgress = 0;
    const goalsDueSoon: Goal[] = [];
    const goalsAtRisk: Goal[] = [];

    const now = new Date();
    const thirtyDaysFromNow = new Date();
    thirtyDaysFromNow.setDate(now.getDate() + 30);

    for (const goal of goals) {
      const targetAmount = Number(goal.targetAmount);
      const currentAmount = Number(goal.currentAmount);
      const progress =
        targetAmount > 0 ? (currentAmount / targetAmount) * 100 : 0;

      totalGoalsAmount += targetAmount;
      totalSavedAmount += currentAmount;
      totalProgress += progress;

      // Goals due soon (within 30 days)
      if (
        goal.dueDate &&
        goal.dueDate <= thirtyDaysFromNow &&
        currentAmount < targetAmount
      ) {
        goalsDueSoon.push(this.mapGoal(goal));
      }

      // Goals at risk (less than 50% complete with less than 60 days remaining)
      if (goal.dueDate && progress < 50) {
        const daysRemaining = Math.ceil(
          (goal.dueDate.getTime() - now.getTime()) / (1000 * 60 * 60 * 24),
        );
        if (daysRemaining <= 60 && daysRemaining > 0) {
          goalsAtRisk.push(this.mapGoal(goal));
        }
      }
    }

    const averageProgress = totalProgress / goals.length;
    const remainingAmount = totalGoalsAmount - totalSavedAmount;

    // Simple recommendation: spread remaining amount over 12 months
    const recommendedMonthlyContribution = remainingAmount / 12;

    return {
      totalGoalsAmount,
      totalSavedAmount,
      averageProgress: Math.round(averageProgress * 100) / 100,
      recommendedMonthlyContribution: Math.max(
        0,
        recommendedMonthlyContribution,
      ),
      goalsDueSoon,
      goalsAtRisk,
    };
  }

  private mapGoal(goal: Prisma.GoalGetPayload<Record<string, never>>): Goal {
    return {
      id: goal.id,
      version: goal.version,
      userId: goal.userId,
      name: goal.name,
      targetAmount: Number(goal.targetAmount),
      dueDate: goal.dueDate || undefined,
      currentAmount: Number(goal.currentAmount),
      currency: goal.currency,
      createdAt: goal.createdAt,
    };
  }

  private mapGoalContribution(
    contribution: Prisma.GoalContributionGetPayload<Record<string, never>>,
  ): GoalContribution {
    return {
      id: contribution.id,
      goalId: contribution.goalId,
      transactionId: contribution.transactionId || undefined,
      amount: Number(contribution.amount),
      date: contribution.date,
    };
  }
}
