import { Module } from '@nestjs/common';

import { JSONScalar } from '../../common/scalars/json.scalar';
import { AccountsModule } from '../accounts/accounts.module';
import { BudgetsModule } from '../budgets/budgets.module';
import { CategoriesModule } from '../categories/categories.module';
import { CategorizationModule } from '../categorization/categorization.module';
import { ContactsModule } from '../contacts/contacts.module';
import { DebtsModule } from '../debts/debts.module';
import { DuplicatesModule } from '../duplicates/duplicates.module';
import { GoalsModule } from '../goals/goals.module';
import { RecurringExpensesModule } from '../recurring-expenses/recurring-expenses.module';
import { TransactionsModule } from '../transactions/transactions.module';
import { TransfersModule } from '../transfers/transfers.module';
import { SyncChangesService } from './sync-changes.service';
import { SyncPushService } from './sync-push.service';
import { SyncRetentionService } from './sync-retention.service';
import { SyncResolver } from './sync.resolver';

@Module({
  imports: [
    AccountsModule,
    BudgetsModule,
    CategoriesModule,
    CategorizationModule,
    ContactsModule,
    DebtsModule,
    DuplicatesModule,
    GoalsModule,
    RecurringExpensesModule,
    TransactionsModule,
    TransfersModule,
  ],
  providers: [
    JSONScalar,
    SyncChangesService,
    SyncPushService,
    SyncRetentionService,
    SyncResolver,
  ],
})
export class SyncModule {}
