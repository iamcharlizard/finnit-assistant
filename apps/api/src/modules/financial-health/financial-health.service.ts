import { Injectable } from '@nestjs/common';
import {
  financialHealth,
  type FinancialHealthInput,
  type FinancialHealthResult,
} from '@finnit/rules/financial-health';
import { cashCrunch, type CashCrunch } from '@finnit/rules/cash-crunch';
import { cents } from '@finnit/rules/advisor-math';
import {
  FinanceInputsService,
  todayKey,
  type Baseline,
  type CardUsage,
  type OpenDebt,
  type Overdue,
} from './finance-inputs.service';

/** Days the balance projection looks ahead. */
export const HEALTH_PROJECTION_DAYS = 45;
/** The cushion the projection should stay above: half a month of essential spending. */
export const HEALTH_BUFFER_MONTHS = 0.5;

/** Everything the score was computed from (the advisor's tools reuse it). */
export interface HealthInputs {
  today: string;
  baseline: Baseline;
  liquidBalance: number;
  debts: OpenDebt[];
  monthlyDebtPayments: number;
  essentialMonthlySpend: number | null;
  cards: CardUsage[];
  cardUsedPct: number | null;
  overdue: Overdue;
  budgetAdherence: number | null;
  projection: CashCrunch;
  bufferAmount: number;
  input: FinancialHealthInput;
}

export interface HealthReport {
  result: FinancialHealthResult;
  inputs: HealthInputs;
  excludedCurrencies: string[];
  computedAt: Date;
}

/**
 * The financial health ("termómetro") from the user's data: gathers the
 * inputs in the primary currency and scores them with `@finnit/rules`'
 * `financialHealth` (no AI). Shown on Inicio and by the advisor.
 */
@Injectable()
export class FinancialHealthService {
  constructor(private readonly finance: FinanceInputsService) {}

  async inputs(userId: string, today = todayKey()): Promise<HealthInputs> {
    const baseline = await this.finance.baseline(userId);
    const currency = baseline.currency;
    const [liquidBalance, debts, cards, overdue, budgetAdherence] =
      await Promise.all([
        this.finance.liquidBalance(userId, currency),
        this.finance.openDebts(userId),
        this.finance.cardUsage(userId, currency),
        this.finance.overdue(userId, currency, today),
        this.finance.budgetAdherence(userId, today),
      ]);
    const monthlyDebtPayments = cents(
      debts.reduce((s, d) => s + d.monthlyPayment, 0),
    );
    const essentialMonthlySpend = await this.finance.essentialMonthlySpend(
      userId,
      currency,
      monthlyDebtPayments,
    );
    const flows = await this.finance.projectionFlows(
      userId,
      baseline,
      today,
      HEALTH_PROJECTION_DAYS,
      overdue,
    );
    const projection = cashCrunch({
      today,
      days: HEALTH_PROJECTION_DAYS,
      startBalance: liquidBalance,
      outflows: flows.outflows,
      inflows: flows.inflows,
    });
    const essential =
      essentialMonthlySpend && essentialMonthlySpend > 0
        ? essentialMonthlySpend
        : baseline.monthlyExpenses;
    const bufferAmount = cents(essential * HEALTH_BUFFER_MONTHS);
    const cardUsedPct = FinanceInputsService.utilization(cards);
    const hasData = baseline.monthlyIncome > 0 || baseline.monthlyExpenses > 0;

    const input: FinancialHealthInput = {
      monthlyIncome: baseline.monthlyIncome,
      monthlyExpenses: baseline.monthlyExpenses,
      monthlyDebtPayments,
      liquidBalance,
      essentialMonthlySpend,
      cardUsedPct,
      overdue: {
        count: overdue.count,
        amount: overdue.amount,
        maxDaysLate: overdue.maxDaysLate,
      },
      budgetAdherence,
      // Without any movement the projection is only today's balance.
      projectedMinBalance: hasData ? projection.minBalance : null,
      bufferAmount,
      monthsOfData: hasData ? baseline.monthsOfData : 0,
      currency,
    };
    return {
      today,
      baseline,
      liquidBalance,
      debts,
      monthlyDebtPayments,
      essentialMonthlySpend,
      cards,
      cardUsedPct,
      overdue,
      budgetAdherence,
      projection,
      bufferAmount,
      input,
    };
  }

  async compute(userId: string, today?: string): Promise<HealthReport> {
    const inputs = await this.inputs(userId, today);
    return {
      result: financialHealth(inputs.input),
      inputs,
      excludedCurrencies: inputs.baseline.excludedCurrencies,
      computedAt: new Date(),
    };
  }
}
