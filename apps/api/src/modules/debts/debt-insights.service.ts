import { Injectable } from '@nestjs/common';
import {
  DebtKind,
  LoanType,
  OccurrenceStatus,
  Prisma,
  RecurringExpenseKind,
  TransactionType,
} from '@finnit/database';
import { PrismaService } from '../../services/prisma.service';
import { countedInTotalsWhere } from '../categories/category-scope';
import { toDateOnly } from '../recurring-expenses/schedule.util';
import { DebtInsights, DebtInsightsArgs } from './dto/debt.dto';
import { DEBT_INCLUDE } from './debts.service';
import { balanceOf } from './debt-ledger';
import { debtInsights, INCOME_MONTHS } from '@finnit/rules/debt-insights';
import { lastMonths } from './debt-insights';
import { LoanTrackingService } from './loan-tracking.service';

/**
 * Numbers for the debts charts. Card MSI plans (recurring expenses of kind
 * installment) come apart in every figure, so the screen can show them with
 * or without them: they use a card's credit line, loans don't.
 */
type PlanRow = Prisma.RecurringExpenseGetPayload<{
  include: { account: { select: { name: true } } };
}>;
type PaidRow = Prisma.RecurringOccurrenceGetPayload<{
  select: {
    dueDate: true;
    expectedAmount: true;
    transaction: { select: { amount: true; txnDate: true } };
  };
}>;

@Injectable()
export class DebtInsightsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly tracking: LoanTrackingService,
  ) {}

  async insights(
    userId: string,
    args: DebtInsightsArgs,
  ): Promise<DebtInsights> {
    const months = Math.min(Math.max(args.months ?? 12, 1), 36);
    const horizon = Math.min(Math.max(args.horizon ?? 24, 1), 120);
    const today = toDateOnly(new Date());
    const window = lastMonths(today, months);
    const since = new Date(`${window[0]}-01T00:00:00.000Z`);

    const loansOnly = args.loansOnly ?? false;
    const [debts, plans, msiPaid, income] = await Promise.all([
      this.prisma.debt.findMany({
        where: {
          userId,
          ...(loansOnly && {
            kind: DebtKind.loan,
            loanType: { not: LoanType.card_installments },
          }),
        },
        include: {
          ...DEBT_INCLUDE,
          recurringExpense: {
            select: { id: true, nextDueDate: true, installmentsPaid: true },
          },
          linkedAccount: { select: { name: true } },
        },
      }),
      // The loans page has no card MSI plans.
      loansOnly
        ? Promise.resolve([] as never[])
        : this.prisma.recurringExpense.findMany({
            where: {
              userId,
              kind: RecurringExpenseKind.installment,
              installmentsTotal: { not: null },
              // Card purchases in installments are debts now.
              debtId: null,
            },
            include: { account: { select: { name: true } } },
            orderBy: { nextDueDate: 'asc' },
          }),
      loansOnly
        ? Promise.resolve([] as never[])
        : this.prisma.recurringOccurrence.findMany({
            where: {
              status: OccurrenceStatus.paid,
              dueDate: { gte: since },
              recurringExpense: {
                userId,
                kind: RecurringExpenseKind.installment,
                debtId: null,
              },
            },
            select: {
              dueDate: true,
              expectedAmount: true,
              transaction: { select: { amount: true, txnDate: true } },
            },
          }),
      this.prisma.transaction.aggregate({
        where: {
          userId,
          type: TransactionType.income,
          isPending: false,
          cancelledAt: null,
          AND: [countedInTotalsWhere()],
          txnDate: {
            gte: new Date(
              `${lastMonths(today, INCOME_MONTHS + 1)[0]}-01T00:00:00.000Z`,
            ),
            lt: new Date(`${monthKeyStart(today)}T00:00:00.000Z`),
          },
        },
        _sum: { amount: true },
      }),
    ]);

    const debtsWithSchedule = await Promise.all(
      debts.map(async (debt) => ({
        ...debt,
        linkedAccountName: debt.linkedAccount?.name ?? null,
        // Its open scheduled payments (only debts still owing are projected).
        schedule:
          debt.recurringExpense && balanceOf(debt) > 0
            ? (await this.tracking.schedule(userId, debt.id))
                .filter(
                  (i) =>
                    i.status === OccurrenceStatus.upcoming ||
                    i.status === OccurrenceStatus.missed,
                )
                .map((i) => ({ dueDate: i.dueDate, amount: i.amount }))
            : null,
      })),
    );

    return debtInsights({
      today,
      months,
      horizon,
      debts: debtsWithSchedule,
      plans: (plans as PlanRow[]).map((plan) => ({
        ...plan,
        installmentsTotal: plan.installmentsTotal!,
        accountName: plan.account?.name ?? null,
      })),
      msiPaid: (msiPaid as PaidRow[]).map((occurrence) => ({
        date: occurrence.transaction?.txnDate ?? occurrence.dueDate,
        amount: Number(
          occurrence.transaction?.amount ?? occurrence.expectedAmount,
        ),
      })),
      income: Number(income._sum.amount ?? 0),
    });
  }
}

/** "YYYY-MM-01" of the date's month. */
function monthKeyStart(date: Date): string {
  return `${date.toISOString().slice(0, 7)}-01`;
}
