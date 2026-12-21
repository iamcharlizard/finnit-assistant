import { Injectable } from '@nestjs/common';
import { LoanType, RecurringExpenseKind } from '@finnit/database';
import { addMonthsTo, cents } from '@finnit/rules/advisor-math';
import { monthlyEquivalent } from '@finnit/rules/schedule';
import {
  spendingPlan,
  suggestedSavingsRate,
  type SavingsSource,
  type SpendingPlan,
} from '@finnit/rules/spending-plan';
import { PrismaService } from '../../services/prisma.service';
import { ValidationError } from '../../common/exceptions/graphql-error.exception';
import { countedInTotalsWhere } from '../categories/category-scope';
import type { CardUsage } from './finance-inputs.service';
import {
  FinancialHealthService,
  type HealthInputs,
} from './financial-health.service';

/** Whole months back the card habits are read from (the current one aside). */
export const CARD_HABIT_MONTHS = 3;
export const SAVINGS_TARGET_MIN = 1;
export const SAVINGS_TARGET_MAX = 80;

export interface SavingsGoalView {
  /** The user's own target; null when they haven't set one. */
  targetPct: number | null;
  /** What the plan would use without a target, and why. */
  suggestedPct: number | null;
  suggestedSource: SavingsSource | null;
  /** What they save now, %; null without income. */
  currentPct: number | null;
  currency: string;
}

export interface PlanResult {
  plan: SpendingPlan;
  inputs: HealthInputs;
  /** The cards in the plan, in the same order as `plan.cards`. */
  cards: CardUsage[];
  /** The target saved by the user (whatever rate this plan used). */
  userTarget: number | null;
}

/**
 * The spending plan ("¿cuánto puedo gastar al mes?", `@finnit/rules/spending-plan`)
 * from the health inputs, the recurring expenses and how each credit card
 * was used in the last whole months; and the user's savings target.
 */
@Injectable()
export class SpendingPlanService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly health: FinancialHealthService,
  ) {}

  async savingsTarget(userId: string): Promise<number | null> {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { savingsTargetPct: true },
    });
    return user?.savingsTargetPct ?? null;
  }

  /** Saves the target (whole %, 1–80) or clears it with null. */
  async setSavingsTarget(userId: string, pct: number | null): Promise<void> {
    if (
      pct !== null &&
      (!Number.isInteger(pct) ||
        pct < SAVINGS_TARGET_MIN ||
        pct > SAVINGS_TARGET_MAX)
    ) {
      throw new ValidationError(
        `The savings target must be a whole number from ${SAVINGS_TARGET_MIN} to ${SAVINGS_TARGET_MAX}`,
      );
    }
    await this.prisma.user.update({
      where: { id: userId },
      data: { savingsTargetPct: pct },
    });
  }

  /** The target, and what the plan suggests without one. */
  async savingsGoal(userId: string): Promise<SavingsGoalView> {
    const [targetPct, inputs] = await Promise.all([
      this.savingsTarget(userId),
      this.health.inputs(userId),
    ]);
    const { monthlyIncome, monthlyExpenses, currency } = inputs.baseline;
    const fixed = await this.recurring(userId, currency).then(
      (r) => r.total + inputs.monthlyDebtPayments,
    );
    const suggested =
      monthlyIncome > 0
        ? suggestedSavingsRate({
            monthlyIncome,
            monthlyExpenses,
            fixed,
            savingsTargetPct: null,
          })
        : null;
    return {
      targetPct,
      suggestedPct: suggested?.rate ?? null,
      suggestedSource: suggested?.source ?? null,
      currentPct:
        monthlyIncome > 0
          ? Math.round(
              ((monthlyIncome - monthlyExpenses) / monthlyIncome) * 1000,
            ) / 10
          : null,
      currency,
    };
  }

  /**
   * The plan. `savingsTargetPct` (a rate to try) wins over the saved
   * target; `monthlyIncome` replaces the average (e.g. what the user said).
   */
  async plan(
    userId: string,
    options: {
      inputs?: HealthInputs;
      today?: string;
      savingsTargetPct?: number | null;
      monthlyIncome?: number | null;
    } = {},
  ): Promise<PlanResult> {
    const inputs =
      options.inputs ?? (await this.health.inputs(userId, options.today));
    const today = inputs.today;
    const currency = inputs.baseline.currency;
    const [userTarget, recurring, habits] = await Promise.all([
      this.savingsTarget(userId),
      this.recurring(userId, currency),
      this.cardHabits(
        userId,
        currency,
        inputs.cards.map((c) => c.id),
        today,
        inputs.baseline.monthsOfData,
      ),
    ]);
    // Card installment plans are paid on their card.
    const plansOnCard = new Map<string, number>();
    for (const d of inputs.debts) {
      const card = d.row.linkedAccountId;
      if (d.row.loanType !== LoanType.card_installments || !card) continue;
      plansOnCard.set(card, (plansOnCard.get(card) ?? 0) + d.monthlyPayment);
    }
    const monthlyIncome =
      options.monthlyIncome && options.monthlyIncome > 0
        ? options.monthlyIncome
        : inputs.baseline.monthlyIncome;
    const plan = spendingPlan({
      monthlyIncome,
      monthlyExpenses: inputs.baseline.monthlyExpenses,
      recurringMonthly: recurring.total,
      monthlyDebtPayments: inputs.monthlyDebtPayments,
      liquidBalance: inputs.liquidBalance,
      essentialMonthlySpend: inputs.essentialMonthlySpend,
      cards: inputs.cards.map((card) => ({
        id: card.id,
        limit: card.limit,
        fixedMonthly: cents(
          (recurring.byAccount.get(card.id) ?? 0) +
            (plansOnCard.get(card.id) ?? 0),
        ),
        monthlySpend: habits.get(card.id) ?? 0,
      })),
      savingsTargetPct:
        options.savingsTargetPct !== undefined
          ? options.savingsTargetPct
          : userTarget,
      healthInput: { ...inputs.input, monthlyIncome },
    });
    return { plan, inputs, cards: inputs.cards, userTarget };
  }

  /** Active recurring expenses (loans aside) a month, in total and per account. */
  private async recurring(userId: string, currency: string) {
    const rows = await this.prisma.recurringExpense.findMany({
      where: {
        userId,
        active: true,
        currency,
        debtId: null,
        kind: { not: RecurringExpenseKind.loan },
      },
      select: {
        amount: true,
        frequency: true,
        interval: true,
        accountId: true,
      },
    });
    const byAccount = new Map<string, number>();
    let total = 0;
    for (const r of rows) {
      const monthly = monthlyEquivalent(
        Number(r.amount),
        r.frequency,
        r.interval,
      );
      total += monthly;
      if (r.accountId) {
        byAccount.set(r.accountId, (byAccount.get(r.accountId) ?? 0) + monthly);
      }
    }
    return { total: cents(total), byAccount };
  }

  /** Average counted spending a month on each card over the last whole months. */
  private async cardHabits(
    userId: string,
    currency: string,
    cardIds: string[],
    today: string,
    monthsOfData: number,
  ): Promise<Map<string, number>> {
    if (cardIds.length === 0) return new Map();
    const month = today.slice(0, 7);
    const from = addMonthsTo(month, -CARD_HABIT_MONTHS);
    const rows = await this.prisma.transaction.groupBy({
      by: ['accountId'],
      where: {
        userId,
        currency,
        type: 'expense',
        isPending: false,
        cancelledAt: null,
        accountId: { in: cardIds },
        txnDate: {
          gte: new Date(`${from}-01T00:00:00.000Z`),
          lt: new Date(`${month}-01T00:00:00.000Z`),
        },
        AND: [countedInTotalsWhere()],
      },
      _sum: { amount: true },
    });
    // A newer user has fewer whole months behind the average
    // (monthsOfData counts the current month too).
    const months = Math.max(
      1,
      Math.min(CARD_HABIT_MONTHS, Math.floor(monthsOfData) - 1),
    );
    return new Map(
      rows.map((r) => [
        r.accountId,
        cents(Number(r._sum.amount ?? 0) / months),
      ]),
    );
  }
}
