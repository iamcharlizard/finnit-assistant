import { Injectable } from '@nestjs/common';
import {
  AccountType,
  DebtStatus,
  LoanType,
  OccurrenceStatus,
} from '@finnit/database';
import { balanceOf, monthlyPaymentOf } from '@finnit/rules/debt-ledger';
import { monthlyEquivalent } from '@finnit/rules/schedule';
import { addDaysTo, cents, dayDiff } from '@finnit/rules/advisor-math';
import type { CashFlowItem } from '@finnit/rules/cash-crunch';
import { PrismaService } from '../../services/prisma.service';
import { NotFoundError } from '../../common/exceptions/graphql-error.exception';
import { localToday } from '../../common/utils/local-date.util';
import { ReportsService } from '../reports/reports.service';
import { BudgetsService } from '../budgets/budgets.service';
import { CreditCardsService } from '../credit-cards/credit-cards.service';
import {
  MISSED_GRACE_DAYS,
  RecurringExpensesService,
} from '../recurring-expenses/recurring-expenses.service';
import { DEBT_INCLUDE, type DebtRow } from '../debts/debts.service';

/** Days in an average month, to spread monthly amounts over days. */
export const AVERAGE_MONTH_DAYS = 30.44;

/** Account types whose money is available now. */
export const LIQUID_ACCOUNT_TYPES: AccountType[] = [
  AccountType.cash,
  AccountType.debit,
  AccountType.savings,
  AccountType.ewallet,
];

export interface Baseline {
  monthlyIncome: number;
  monthlyExpenses: number;
  monthsOfData: number;
  /** The primary currency every figure is in. */
  currency: string;
  excludedCurrencies: string[];
}

export interface OpenDebt {
  row: DebtRow;
  balance: number;
  monthlyPayment: number;
  /** Monthly rate as a fraction (24% a year → 0.02). */
  monthlyRate: number;
}

export interface Overdue {
  count: number;
  amount: number;
  maxDaysLate: number;
  items: { date: string; amount: number; label?: string }[];
}

export interface CardUsage {
  id: string;
  name: string;
  used: number;
  limit: number | null;
}

/** Today in Mexico City as `YYYY-MM-DD`. */
export function todayKey(now: Date = new Date()): string {
  return localToday(undefined, now).toISOString().slice(0, 10);
}

const dayOf = (date: Date) => date.toISOString().slice(0, 10);
const dateOf = (day: string) => new Date(`${day}T00:00:00.000Z`);

/**
 * The figures behind the financial health and the advisor's tools, always
 * in the user's primary currency: what comes in and goes out a month,
 * liquid money, debts, overdue payments, card use, budgets and the
 * balance projection. Read only (upcomingPayments may generate scheduled
 * payments, as everywhere else).
 */
@Injectable()
export class FinanceInputsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly reports: ReportsService,
    private readonly budgets: BudgetsService,
    private readonly cards: CreditCardsService,
    private readonly recurring: RecurringExpensesService,
  ) {}

  async baseline(userId: string): Promise<Baseline> {
    const b = await this.reports.getCashFlowBaseline(userId);
    return {
      monthlyIncome: b.monthlyIncome,
      monthlyExpenses: b.monthlyExpenses,
      monthsOfData: b.monthsOfData,
      currency: b.currency,
      excludedCurrencies: b.excludedCurrencies,
    };
  }

  /** Cash, debit, savings and e-wallet accounts in the total, in `currency`. */
  async liquidBalance(userId: string, currency: string): Promise<number> {
    const accounts = await this.prisma.account.findMany({
      where: {
        userId,
        archived: false,
        includeInTotal: true,
        currency,
        type: { in: LIQUID_ACCOUNT_TYPES },
      },
      select: { balanceCurrent: true },
    });
    return cents(accounts.reduce((s, a) => s + Number(a.balanceCurrent), 0));
  }

  /** Debts still owed, with their monthly payment and rate. */
  async openDebts(userId: string): Promise<OpenDebt[]> {
    const rows = await this.prisma.debt.findMany({
      where: { userId, status: DebtStatus.active },
      include: DEBT_INCLUDE,
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
    });
    return rows
      .map((row) => {
        const balance = balanceOf(row);
        return {
          row,
          balance: cents(balance),
          monthlyPayment: balance > 0 ? cents(monthlyPaymentOf(row)) : 0,
          monthlyRate: row.interestRateAnnual
            ? Number(row.interestRateAnnual) / 100 / 12
            : 0,
        };
      })
      .filter((d) => d.balance > 0);
  }

  /**
   * Payments already late: missed scheduled payments (recurring and loans)
   * or ones still open more than MISSED_GRACE_DAYS after their date, and
   * personal-loan installments past their deadline not fully paid.
   */
  async overdue(
    userId: string,
    currency: string,
    today: string,
  ): Promise<Overdue> {
    const graceCut = dateOf(addDaysTo(today, -MISSED_GRACE_DAYS));
    const [occurrences, installments] = await Promise.all([
      this.prisma.recurringOccurrence.findMany({
        where: {
          recurringExpense: {
            userId,
            active: true,
            currency,
            // A card's purchases in installments are billed by the card:
            // its cycle (card use, card_unpaid) covers them.
            NOT: { debt: { is: { loanType: LoanType.card_installments } } },
          },
          OR: [
            { status: OccurrenceStatus.missed, dueDate: { lt: dateOf(today) } },
            { status: OccurrenceStatus.upcoming, dueDate: { lt: graceCut } },
          ],
        },
        select: { dueDate: true, expectedAmount: true, paidAmount: true },
      }),
      this.prisma.debtChargeInstallment.findMany({
        where: {
          dueDate: { lt: dateOf(today) },
          charge: {
            debt: {
              userId,
              status: DebtStatus.active,
              loanType: LoanType.personal,
              installmentAmount: null,
            },
          },
        },
        select: { dueDate: true, amount: true, paidAmount: true },
      }),
    ]);
    const items: Overdue['items'] = [];
    for (const o of occurrences) {
      const due = cents(Number(o.expectedAmount) - Number(o.paidAmount));
      if (due > 0) items.push({ date: dayOf(o.dueDate), amount: due });
    }
    for (const i of installments) {
      const due = cents(Number(i.amount) - Number(i.paidAmount));
      if (due > 0 && i.dueDate)
        items.push({ date: dayOf(i.dueDate), amount: due });
    }
    return {
      count: items.length,
      amount: cents(items.reduce((s, i) => s + i.amount, 0)),
      maxDaysLate: items.reduce(
        (max, i) => Math.max(max, dayDiff(i.date, today)),
        0,
      ),
      items,
    };
  }

  /** Each credit card in `currency`: what it owes and its limit (the user's, else the bank's). */
  async cardUsage(userId: string, currency: string): Promise<CardUsage[]> {
    const cards = await this.prisma.account.findMany({
      where: { userId, archived: false, currency, type: AccountType.credit },
      select: {
        id: true,
        name: true,
        balanceCurrent: true,
        metadata: true,
        linkedAccounts: { select: { creditLimit: true }, take: 1 },
      },
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
    });
    return Promise.all(
      cards.map(async (card) => {
        const usage = await this.cards.creditUsage(userId, card.id);
        const own = (card.metadata as { creditLimit?: unknown } | null)
          ?.creditLimit;
        const bank = card.linkedAccounts[0]?.creditLimit;
        const limit =
          typeof own === 'number' && own > 0
            ? own
            : bank && Number(bank) > 0
              ? Number(bank)
              : null;
        return {
          id: card.id,
          name: card.name,
          used: cents(Math.max(0, usage?.used ?? -Number(card.balanceCurrent))),
          limit,
        };
      }),
    );
  }

  /** Share of the cards' limits in use (only cards with a limit); null without them. */
  static utilization(cards: CardUsage[]): number | null {
    const withLimit = cards.filter((c) => c.limit !== null);
    const limits = withLimit.reduce((s, c) => s + (c.limit ?? 0), 0);
    if (limits <= 0) return null;
    return (withLimit.reduce((s, c) => s + c.used, 0) / limits) * 100;
  }

  /**
   * Essential spending a month: the recurring expenses the AI judged
   * essential plus the debt payments. Null until something was judged.
   */
  async essentialMonthlySpend(
    userId: string,
    currency: string,
    monthlyDebtPayments: number,
  ): Promise<number | null> {
    const expenses = await this.prisma.recurringExpense.findMany({
      where: { userId, active: true, currency, essentialLevel: { not: null } },
      select: {
        amount: true,
        frequency: true,
        interval: true,
        essentialLevel: true,
      },
    });
    if (expenses.length === 0) return null;
    const essential = expenses
      .filter((e) => e.essentialLevel === 'essential')
      .reduce(
        (s, e) =>
          s + monthlyEquivalent(Number(e.amount), e.frequency, e.interval),
        0,
      );
    return cents(essential + monthlyDebtPayments);
  }

  /** Share of this month's category caps not exceeded, 0–1; null without a budget. */
  async budgetAdherence(userId: string, today: string): Promise<number | null> {
    const [year, month] = today.split('-').map(Number);
    try {
      const summary = await this.budgets.getBudgetSummary(userId, year, month);
      if (summary.categoryCount === 0) return null;
      return (
        (summary.categoryCount - summary.categoriesOverBudget) /
        summary.categoryCount
      );
    } catch (error) {
      if (error instanceof NotFoundError) return null;
      throw error;
    }
  }

  /** Active recurring expenses' monthly cost in `currency` (loans included). */
  async recurringMonthly(userId: string, currency: string): Promise<number> {
    const summary = await this.recurring.summary(userId);
    return cents(
      summary.totals.find((t) => t.currency === currency)?.monthlyCost ?? 0,
    );
  }

  /** Scheduled payments still open between two days, in `currency`. */
  async openPayments(
    userId: string,
    currency: string,
    from: string,
    to: string,
  ) {
    const payments = await this.recurring.upcomingPayments(userId, {
      from: dateOf(from),
      to: dateOf(to),
    });
    return payments
      .filter(
        (p) =>
          p.recurringExpense.currency === currency &&
          p.status !== OccurrenceStatus.paid &&
          p.status !== OccurrenceStatus.skipped,
      )
      .map((p) => ({
        payment: p,
        due: cents(p.expectedAmount - (p.paidAmount ?? 0)),
      }))
      .filter((p) => p.due > 0);
  }

  /** Personal-loan installments with a deadline in the window, not paid yet. */
  async personalInstallments(
    userId: string,
    from: string,
    to: string,
  ): Promise<CashFlowItem[]> {
    const rows = await this.prisma.debtChargeInstallment.findMany({
      where: {
        dueDate: { gte: dateOf(from), lte: dateOf(to) },
        charge: {
          debt: {
            userId,
            status: DebtStatus.active,
            loanType: LoanType.personal,
            installmentAmount: null,
          },
        },
      },
      select: { dueDate: true, amount: true, paidAmount: true },
    });
    return rows
      .map((r) => ({
        date: r.dueDate ? dayOf(r.dueDate) : null,
        amount: cents(Number(r.amount) - Number(r.paidAmount)),
      }))
      .filter((r) => r.amount > 0);
  }

  /**
   * What the balance projection needs for the next `days` days: scheduled
   * payments, late ones and personal-loan installments as outflows, the
   * spending outside them spread day by day, and the average income spread
   * day by day as inflows.
   */
  async projectionFlows(
    userId: string,
    baseline: Baseline,
    today: string,
    days: number,
    overdue: Overdue,
  ): Promise<{ outflows: CashFlowItem[]; inflows: CashFlowItem[] }> {
    const end = addDaysTo(today, Math.max(0, days - 1));
    const [payments, installments, recurringMonthly] = await Promise.all([
      this.openPayments(userId, baseline.currency, today, end),
      this.personalInstallments(userId, today, end),
      this.recurringMonthly(userId, baseline.currency),
    ]);
    const outflows: CashFlowItem[] = [
      ...overdue.items.map((i) => ({ date: i.date, amount: i.amount })),
      ...payments.map((p) => ({
        date: dayOf(p.payment.dueDate),
        amount: p.due,
      })),
      ...installments,
    ];
    const inflows: CashFlowItem[] = [];
    const dailySpend =
      Math.max(0, baseline.monthlyExpenses - recurringMonthly) /
      AVERAGE_MONTH_DAYS;
    const dailyIncome =
      Math.max(0, baseline.monthlyIncome) / AVERAGE_MONTH_DAYS;
    for (let i = 0; i < days; i++) {
      const date = addDaysTo(today, i);
      if (dailySpend > 0) outflows.push({ date, amount: dailySpend });
      if (dailyIncome > 0) inflows.push({ date, amount: dailyIncome });
    }
    return { outflows, inflows };
  }
}
