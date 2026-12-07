import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../services/prisma.service';
import {
  MonthlyReport,
  CategoryExpense,
  CashFlowBaseline,
  CashFlowProjection,
  DailyCashFlow,
  MonthToDateComparison,
  WhatIfInput,
  WhatIfResult,
} from './dto/report.dto';
import { ValidationError } from '../../common/exceptions/graphql-error.exception';
import { compareMonthToDate } from './month-comparison';
import { loadCategoryI18n } from '../categories/category-names';
import { countedInTotalsWhere } from '../categories/category-scope';
import { AppLocale, DEFAULT_LOCALE } from '../translation/locale';
import { mainCurrency } from '@finnit/rules/balance-history';

@Injectable()
export class ReportsService {
  constructor(private readonly prisma: PrismaService) {}

  async getMonthlyReport(
    userId: string,
    year: number,
    month: number,
    locale: AppLocale = DEFAULT_LOCALE,
  ): Promise<MonthlyReport> {
    // The whole month in UTC, like the dates imported from banks and
    // statements (midnight UTC of the day): up to, not including, the 1st of
    // the next month, so the last day counts entirely.
    // Pending transactions are left out until they are confirmed, and so
    // are the categories the user left out of the totals.
    const monthWhere = {
      userId,
      isPending: false,
      cancelledAt: null,
      AND: [countedInTotalsWhere()],
      txnDate: {
        gte: new Date(Date.UTC(year, month - 1, 1)),
        lt: new Date(Date.UTC(year, month, 1)),
      },
    };

    // Get income and expenses for the month
    const [incomeData, expenseData] = await Promise.all([
      this.prisma.transaction.aggregate({
        where: { ...monthWhere, type: 'income' },
        _sum: { amount: true },
      }),
      this.prisma.transaction.aggregate({
        where: { ...monthWhere, type: 'expense' },
        _sum: { amount: true },
      }),
    ]);

    const totalIncome = Number(incomeData._sum.amount || 0);
    const totalExpenses = Number(expenseData._sum.amount || 0);

    // Category breakdown, with the names in the request's locale (one query).
    const categoryExpenses = await this.prisma.transaction.groupBy({
      by: ['categoryId'],
      where: { ...monthWhere, type: 'expense', categoryId: { not: null } },
      _sum: { amount: true },
    });
    const names = await loadCategoryI18n(
      this.prisma,
      categoryExpenses.flatMap((e) => (e.categoryId ? [e.categoryId] : [])),
      locale,
    );

    const categoryBreakdown: CategoryExpense[] = [];
    for (const expense of categoryExpenses) {
      if (!expense.categoryId) continue;
      const amount = Number(expense._sum.amount || 0);
      const percentage = totalExpenses > 0 ? (amount / totalExpenses) * 100 : 0;

      categoryBreakdown.push({
        categoryId: expense.categoryId,
        categoryName: names.get(expense.categoryId)?.name || 'Unknown',
        amount,
        percentage: Math.round(percentage * 100) / 100,
      });
    }

    // Get user's currency (from first account)
    const userAccount = await this.prisma.account.findFirst({
      where: { userId },
    });

    return {
      year,
      month,
      currency: userAccount?.currency || 'MXN',
      totalIncome,
      totalExpenses,
      netIncome: totalIncome - totalExpenses,
      categoryBreakdown,
    };
  }

  /**
   * Confirmed income and expenses day by day, every day from `from` to
   * `to` (YYYY-MM-DD, at most 92 days), zeros included. Days are UTC days,
   * like the monthly report (movements are stored at midnight UTC of their
   * local day); transfers are left out.
   */
  async getDailyCashFlow(
    userId: string,
    from: string,
    to: string,
  ): Promise<DailyCashFlow[]> {
    const start = parseDay(from);
    const end = parseDay(to);
    if (!start || !end || end < start) {
      throw new ValidationError('Invalid date range');
    }
    const days = Math.round((end.getTime() - start.getTime()) / DAY_MS) + 1;
    if (days > MAX_CASH_FLOW_DAYS) {
      throw new ValidationError(
        `The range can't be longer than ${MAX_CASH_FLOW_DAYS} days`,
      );
    }

    const groups = await this.prisma.transaction.groupBy({
      by: ['txnDate', 'type'],
      where: {
        userId,
        isPending: false,
        cancelledAt: null,
        type: { in: ['income', 'expense'] },
        txnDate: { gte: start, lt: new Date(end.getTime() + DAY_MS) },
        AND: [countedInTotalsWhere()],
      },
      _sum: { amount: true },
    });

    const byDay = new Map<string, DailyCashFlow>();
    for (let i = 0; i < days; i++) {
      const date = new Date(start.getTime() + i * DAY_MS)
        .toISOString()
        .slice(0, 10);
      byDay.set(date, { date, income: 0, expenses: 0 });
    }
    for (const group of groups) {
      const day = byDay.get(group.txnDate.toISOString().slice(0, 10));
      if (!day) continue;
      const amount = Number(group._sum.amount ?? 0);
      if (group.type === 'income') day.income += amount;
      else day.expenses += amount;
    }
    return [...byDay.values()];
  }

  /**
   * This month up to `today` (YYYY-MM-DD) against the same days of last
   * month, for income and expenses, counted like dailyCashFlow. Sources
   * that come every month and haven't come yet this month are left out of
   * last month (see month-comparison.ts).
   */
  async getMonthToDateComparison(
    userId: string,
    today: string,
  ): Promise<MonthToDateComparison> {
    const end = parseDay(today);
    if (!end) throw new ValidationError('Invalid date');
    // From the 1st of the month before last (to know what comes monthly).
    const start = new Date(
      Date.UTC(end.getUTCFullYear(), end.getUTCMonth() - 2, 1),
    );
    const rows = await this.prisma.transaction.findMany({
      where: {
        userId,
        isPending: false,
        cancelledAt: null,
        type: { in: ['income', 'expense'] },
        txnDate: { gte: start, lt: new Date(end.getTime() + DAY_MS) },
        AND: [countedInTotalsWhere()],
      },
      select: {
        type: true,
        amount: true,
        txnDate: true,
        aliasId: true,
        merchantName: true,
        description: true,
      },
    });
    return compareMonthToDate(
      rows.map((row) => ({
        type: row.type === 'income' ? 'income' : 'expense',
        amount: Number(row.amount),
        date: row.txnDate.toISOString().slice(0, 10),
        aliasId: row.aliasId,
        merchantName: row.merchantName,
        description: row.description,
      })),
      today,
    );
  }

  /**
   * The current balance of the non-archived accounts and the average
   * monthly income and expenses over the last 6 months, divided by the
   * months the user actually has data for (a new user is not averaged
   * against empty months). Everything is in the primary currency (MXN when
   * an included account uses it, else the one most of them use): accounts
   * and movements in other currencies are left out and listed in
   * `excludedCurrencies`, never added up at face value.
   */
  async getCashFlowBaseline(userId: string): Promise<CashFlowBaseline> {
    const accounts = await this.prisma.account.findMany({
      // Like the total balance on Inicio: accounts left out of it stay out.
      where: { userId, archived: false, includeInTotal: true },
    });
    const currencies = accounts.map((a) => a.currency.toUpperCase());
    const currency = mainCurrency(currencies) ?? 'MXN';
    const excludedCurrencies = [...new Set(currencies)]
      .filter((c) => c !== currency)
      .sort();

    const currentBalance = accounts
      .filter((account) => account.currency.toUpperCase() === currency)
      .reduce((sum, account) => sum + Number(account.balanceCurrent), 0);

    const sixMonthsAgo = new Date();
    sixMonthsAgo.setMonth(sixMonthsAgo.getMonth() - 6);
    const window = {
      userId,
      currency,
      isPending: false,
      cancelledAt: null,
      txnDate: { gte: sixMonthsAgo },
      AND: [countedInTotalsWhere()],
    };

    const [income, expenses, first] = await Promise.all([
      this.prisma.transaction.aggregate({
        where: { ...window, type: 'income' },
        _sum: { amount: true },
      }),
      this.prisma.transaction.aggregate({
        where: { ...window, type: 'expense' },
        _sum: { amount: true },
      }),
      this.prisma.transaction.aggregate({
        where: { ...window, type: { in: ['income', 'expense'] } },
        _min: { txnDate: true },
      }),
    ]);

    const months = monthsOfData(first._min.txnDate);
    return {
      currentBalance,
      monthlyIncome: Number(income._sum.amount || 0) / months,
      monthlyExpenses: Number(expenses._sum.amount || 0) / months,
      monthsOfData: months,
      currency,
      excludedCurrencies,
    };
  }

  async getCashFlowProjection(
    userId: string,
    monthsAhead = 6,
  ): Promise<CashFlowProjection[]> {
    const { currentBalance, monthlyIncome, monthlyExpenses } =
      await this.getCashFlowBaseline(userId);

    const projections: CashFlowProjection[] = [];
    let projectedBalance = currentBalance;

    for (let i = 1; i <= monthsAhead; i++) {
      const projectionDate = new Date();
      projectionDate.setMonth(projectionDate.getMonth() + i);

      projectedBalance = projectedBalance + monthlyIncome - monthlyExpenses;

      projections.push({
        date: projectionDate,
        projectedBalance,
        description: `Month ${i} projection`,
      });
    }

    return projections;
  }

  async runWhatIfScenario(
    userId: string,
    input: WhatIfInput,
  ): Promise<WhatIfResult> {
    // Get current total balance
    const accounts = await this.prisma.account.findMany({
      // Like the total balance on Inicio: accounts left out of it stay out.
      where: { userId, archived: false, includeInTotal: true },
    });

    const startingBalance = accounts.reduce(
      (sum, account) => sum + Number(account.balanceCurrent),
      0,
    );

    const projections: CashFlowProjection[] = [];
    let currentBalance = startingBalance;
    const netMonthly = input.monthlyIncome - input.monthlyExpenses;

    for (let i = 1; i <= input.monthsToProject; i++) {
      currentBalance += netMonthly;

      const projectionDate = new Date(input.startDate);
      projectionDate.setMonth(projectionDate.getMonth() + i);

      projections.push({
        date: projectionDate,
        projectedBalance: currentBalance,
        description: `${input.scenarioName} - Month ${i}`,
      });
    }

    return {
      scenarioName: input.scenarioName,
      projections,
      finalBalance: currentBalance,
      totalSavings: currentBalance - startingBalance,
    };
  }
}

const AVERAGE_MONTH_DAYS = 30.44;

/** Months between the first transaction and now, from 1 to 6. */
export function monthsOfData(
  firstTxnDate: Date | null,
  now: Date = new Date(),
): number {
  if (!firstTxnDate) return 1;
  const days = (now.getTime() - firstTxnDate.getTime()) / 86_400_000;
  return Math.min(6, Math.max(1, Math.ceil(days / AVERAGE_MONTH_DAYS)));
}

const DAY_MS = 24 * 60 * 60 * 1000;
export const MAX_CASH_FLOW_DAYS = 92;

/** Midnight UTC of a YYYY-MM-DD day, or null. */
function parseDay(value: string): Date | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const date = new Date(`${value}T00:00:00.000Z`);
  return Number.isNaN(date.getTime()) ||
    date.toISOString().slice(0, 10) !== value
    ? null
    : date;
}
