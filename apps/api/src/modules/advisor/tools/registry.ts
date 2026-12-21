import { Injectable } from '@nestjs/common';
import type { AdvisorToolName } from '@finnit/rules/advisor-events';
import type { ToolDef } from '../../ai/providers/ai-provider';
import { PrismaService } from '../../../services/prisma.service';
import { FinanceInputsService } from '../../financial-health/finance-inputs.service';
import { FinancialHealthService } from '../../financial-health/financial-health.service';
import { RecurringExpensesService } from '../../recurring-expenses/recurring-expenses.service';
import { RecurringEssentialsService } from '../../recurring-expenses/essentials/recurring-essentials.service';
import { CreditCardsService } from '../../credit-cards/credit-cards.service';
import { BudgetsService } from '../../budgets/budgets.service';
import { GoalsService } from '../../goals/goals.service';
import { SpendingPlanService } from '../../financial-health/spending-plan.service';
import { ExchangeRatesService } from '../../exchange-rates/exchange-rates.service';
import { AdvisorActionsService } from '../actions/advisor-actions.service';
import { proposeActionTool } from './actions.tool';
import { affordabilityTool } from './affordability.tool';
import { budgetsTool } from './budgets.tool';
import { cardsTool } from './cards.tool';
import { cashCrunchTool } from './cash-crunch.tool';
import { cashFlowTool } from './cash-flow.tool';
import { debtsTool } from './debts.tool';
import { emergencyTool } from './emergency.tool';
import { exchangeRateTool } from './exchange-rate.tool';
import { financialHealthTool } from './financial-health.tool';
import { goalsTool } from './goals.tool';
import { incomeScenarioTool } from './income-scenario.tool';
import { helpTool } from './help.tool';
import { msiTool } from './msi.tool';
import { payoffTool } from './payoff.tool';
import { paymentsTool } from './payments.tool';
import { priceChangesTool } from './price-changes.tool';
import { askUserTool, essentialsTool } from './questions.tool';
import { recurringTool } from './recurring.tool';
import { spendingTool } from './spending.tool';
import { spendingPlanTool } from './spending-plan.tool';
import { movementsSearchTool } from './movements-search.tool';
import type { AdvisorTool, ToolDeps } from './tool.types';

/** Every tool, in the order the model sees them. */
export function buildTools(deps: ToolDeps): AdvisorTool[] {
  return [
    financialHealthTool(deps),
    cashFlowTool(deps),
    spendingPlanTool(deps),
    spendingTool(deps),
    movementsSearchTool(deps),
    debtsTool(deps),
    payoffTool(deps),
    cardsTool(deps),
    recurringTool(deps),
    paymentsTool(deps),
    priceChangesTool(deps),
    essentialsTool(deps),
    askUserTool(deps),
    affordabilityTool(deps),
    msiTool(deps),
    emergencyTool(deps),
    cashCrunchTool(deps),
    budgetsTool(deps),
    goalsTool(deps),
    exchangeRateTool(deps),
    incomeScenarioTool(deps),
    helpTool(),
    proposeActionTool(deps),
  ];
}

/** The advisor's tools, by name (names as in ADVISOR_TOOL_NAMES). */
@Injectable()
export class AdvisorToolRegistry {
  private readonly tools: Map<string, AdvisorTool>;

  constructor(
    prisma: PrismaService,
    finance: FinanceInputsService,
    health: FinancialHealthService,
    recurring: RecurringExpensesService,
    essentials: RecurringEssentialsService,
    cards: CreditCardsService,
    budgets: BudgetsService,
    goals: GoalsService,
    actions: AdvisorActionsService,
    plans: SpendingPlanService,
    rates: ExchangeRatesService,
  ) {
    this.tools = new Map(
      buildTools({
        prisma,
        finance,
        health,
        recurring,
        essentials,
        cards,
        budgets,
        goals,
        actions,
        plans,
        rates,
      }).map((t) => [t.name, t]),
    );
  }

  get(name: string): AdvisorTool | undefined {
    return this.tools.get(name);
  }

  names(): AdvisorToolName[] {
    return [...this.tools.keys()] as AdvisorToolName[];
  }

  definitions(): ToolDef[] {
    return [...this.tools.values()].map((t) => ({
      name: t.name,
      description: t.description,
      parameters: t.parameters,
    }));
  }
}
