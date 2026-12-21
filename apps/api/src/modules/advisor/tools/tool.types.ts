import type { PrismaService } from '../../../services/prisma.service';
import type { AdvisorBlock } from '@finnit/rules/advisor-blocks';
import type { AdvisorToolName } from '@finnit/rules/advisor-events';
import type { JsonSchema } from '../../ai/providers/ai-provider';
import type { AppLocale } from '../../translation/locale';
import type { FinanceInputsService } from '../../financial-health/finance-inputs.service';
import type { FinancialHealthService } from '../../financial-health/financial-health.service';
import type { RecurringExpensesService } from '../../recurring-expenses/recurring-expenses.service';
import type { RecurringEssentialsService } from '../../recurring-expenses/essentials/recurring-essentials.service';
import type { CreditCardsService } from '../../credit-cards/credit-cards.service';
import type { BudgetsService } from '../../budgets/budgets.service';
import type { GoalsService } from '../../goals/goals.service';
import type { FactRegistry, RefRegistry } from '../facts';
import type { AdvisorActionsService } from '../actions/advisor-actions.service';
import type { SpendingPlanService } from '../../financial-health/spending-plan.service';
import type { ExchangeRatesService } from '../../exchange-rates/exchange-rates.service';
import type { IncomeScenario } from './income-scenario';

/** What a tool knows about the turn it runs in. */
export interface ToolContext {
  userId: string;
  locale: AppLocale;
  /** `YYYY-MM-DD` in Mexico City. */
  today: string;
  /** The privacy PIN is open on this request: private names may be shown. */
  privacyUnlocked: boolean;
  conversationId: string;
  /** The assistant message being written. */
  messageId: string;
  facts: FactRegistry;
  refs: RefRegistry;
  /** Answers to question blocks in this conversation, by question id (latest wins). */
  answers: Map<string, string[]>;
  signal: AbortSignal;
  /**
   * The conversation's income simulation (`set_income_scenario`), shared by
   * the turn's tool calls; null or empty: none.
   */
  scenario?: { value: IncomeScenario | null };
  /** This tool call read simulated figures: its blocks are marked. */
  call?: { simulated: boolean };
  /** Per-turn memo (e.g. the health inputs several tools read). */
  memo<T>(key: string, load: () => Promise<T>): Promise<T>;
}

export interface ToolOutput {
  /** Compact JSON for the model; figures as fact refs. */
  data: Record<string, unknown>;
  /** Blocks for the client (their ids are listed in `data.blocks`). */
  blocks?: AdvisorBlock[];
  /** ask_user / propose_action: the turn ends after this round. */
  endsTurn?: boolean;
}

export interface AdvisorTool {
  name: AdvisorToolName;
  description: string;
  /** Flat JSON Schema (object, enums, numbers, strings; no unions). */
  parameters: JsonSchema;
  run(ctx: ToolContext, input: Record<string, unknown>): Promise<ToolOutput>;
}

/** Services the tools read through. */
export interface ToolDeps {
  prisma: PrismaService;
  finance: FinanceInputsService;
  health: FinancialHealthService;
  recurring: RecurringExpensesService;
  essentials: RecurringEssentialsService;
  cards: CreditCardsService;
  budgets: BudgetsService;
  goals: GoalsService;
  actions: AdvisorActionsService;
  plans: SpendingPlanService;
  rates: ExchangeRatesService;
}

/** An object schema with only optional or required flat properties. */
export function objectSchema(
  properties: Record<string, JsonSchema>,
  required: string[] = [],
): JsonSchema {
  return {
    type: 'object',
    properties,
    required,
    additionalProperties: false,
  };
}
