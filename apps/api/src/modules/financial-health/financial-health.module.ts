import { Module } from '@nestjs/common';
import { BudgetsModule } from '../budgets/budgets.module';
import { CreditCardsModule } from '../credit-cards/credit-cards.module';
import { RecurringExpensesModule } from '../recurring-expenses/recurring-expenses.module';
import { ReportsModule } from '../reports/reports.module';
import { FinanceInputsService } from './finance-inputs.service';
import { FinancialHealthResolver } from './financial-health.resolver';
import { FinancialHealthService } from './financial-health.service';

/** The financial health score (Inicio and the advisor) and the inputs behind it. */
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
  ],
  exports: [FinanceInputsService, FinancialHealthService],
})
export class FinancialHealthModule {}
