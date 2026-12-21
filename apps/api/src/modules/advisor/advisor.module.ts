import { Module } from '@nestjs/common';
import { AiModule } from '../ai/ai.module';
import { BudgetsModule } from '../budgets/budgets.module';
import { CreditCardsModule } from '../credit-cards/credit-cards.module';
import { FeatureFlagsModule } from '../feature-flags/feature-flags.module';
import { ExchangeRatesModule } from '../exchange-rates/exchange-rates.module';
import { FinancialHealthModule } from '../financial-health/financial-health.module';
import { GoalsModule } from '../goals/goals.module';
import { PrivacyModule } from '../privacy/privacy.module';
import { RecurringExpensesModule } from '../recurring-expenses/recurring-expenses.module';
import { AdvisorActionsService } from './actions/advisor-actions.service';
import { AdvisorConversationsService } from './advisor-conversations.service';
import { AdvisorQuotaModule } from './advisor-quota.module';
import { AdvisorTurnsService } from './advisor-turns.service';
import { AdvisorController } from './advisor.controller';
import { AdvisorResolver } from './advisor.resolver';
import { ConversationLoopService } from './conversation-loop.service';
import { AdvisorToolRegistry } from './tools/registry';
import { AdvisorUsageResolver } from './usage/advisor-usage.resolver';
import { AdvisorUsageService } from './usage/advisor-usage.service';

/** The AI financial advisor: chat (SSE), tools, actions with confirmation. */
@Module({
  imports: [
    AiModule,
    AdvisorQuotaModule,
    BudgetsModule,
    CreditCardsModule,
    FeatureFlagsModule,
    FinancialHealthModule,
    ExchangeRatesModule,
    GoalsModule,
    PrivacyModule,
    RecurringExpensesModule,
  ],
  controllers: [AdvisorController],
  providers: [
    AdvisorResolver,
    AdvisorConversationsService,
    AdvisorTurnsService,
    AdvisorActionsService,
    AdvisorToolRegistry,
    ConversationLoopService,
    AdvisorUsageResolver,
    AdvisorUsageService,
  ],
})
export class AdvisorModule {}
