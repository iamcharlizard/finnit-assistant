import { Module } from '@nestjs/common';

import { JSONScalar } from '../../common/scalars/json.scalar';
import { AccountsModule } from '../accounts/accounts.module';
import { CategoriesModule } from '../categories/categories.module';
import { DebtsModule } from '../debts/debts.module';
import { DuplicatesModule } from '../duplicates/duplicates.module';
import { RecurringExpensesModule } from '../recurring-expenses/recurring-expenses.module';
import { TransactionsModule } from '../transactions/transactions.module';
import { TransfersModule } from '../transfers/transfers.module';
import { SyncChangesService } from './sync-changes.service';
import { SyncPushService } from './sync-push.service';
import { SyncResolver } from './sync.resolver';

@Module({
  imports: [
    AccountsModule,
    CategoriesModule,
    DebtsModule,
    DuplicatesModule,
    RecurringExpensesModule,
    TransactionsModule,
    TransfersModule,
  ],
  providers: [JSONScalar, SyncChangesService, SyncPushService, SyncResolver],
})
export class SyncModule {}
