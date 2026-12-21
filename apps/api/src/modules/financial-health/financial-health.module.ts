import { Module } from '@nestjs/common';
import { BudgetsModule } from '../budgets/budgets.module';
import { CreditCardsModule } from '../credit-cards/credit-cards.module';
import { RecurringExpensesModule } from '../recurring-expenses/recurring-expenses.module';
import { ReportsModule } from '../reports/reports.module';
import { FinanceInputsService } from './finance-inputs.service';
import { FinancialHealthResolver } from './financial-health.resolver';
import { FinancialHealthService } from './financial-health.service';
import { SpendingPlanResolver } from './spending-plan.resolver';
import { SpendingPlanService } from './spending-plan.service';

/** The financial health score (Inicio and the advisor), the inputs behind it and the spending plan. */
@Module({
  imports: [
    ReportsModule,
    BudgetsModule,
    CreditCardsModule,
    RecurringExpensesModule,
  ],
  providers: [
    FinanceInputsService,
    FinancialHealthService,
    FinancialHealthResolver,
    SpendingPlanService,
    SpendingPlanResolver,
  ],
  exports: [FinanceInputsService, FinancialHealthService, SpendingPlanService],
})
export class FinancialHealthModule {}
