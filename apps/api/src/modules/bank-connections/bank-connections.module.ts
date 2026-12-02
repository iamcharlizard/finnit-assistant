import { Module } from '@nestjs/common';
import { NotificationsModule } from '../notifications/notifications.module';
import { StatementsModule } from '../statements/statements.module';
import { TransfersModule } from '../transfers/transfers.module';
import { CategorizationModule } from '../categorization/categorization.module';
import { DebtsModule } from '../debts/debts.module';
import { RecurringExpensesModule } from '../recurring-expenses/recurring-expenses.module';
import { GlobalSettingsModule } from '../global-settings/global-settings.module';
import { SyncReviewService } from './sync-review.service';
import { SyncReviewResolver } from './sync-review.resolver';
import { BankConnectionsResolver } from './bank-connections.resolver';
import { BankConnectionsScheduler } from './bank-connections.scheduler';
import { BankConnectionsService } from './bank-connections.service';
import { SyncfyClient } from './syncfy/syncfy.client';

@Module({
  imports: [
    StatementsModule,
    NotificationsModule,
    TransfersModule,
    CategorizationModule,
    DebtsModule,
    RecurringExpensesModule,
    GlobalSettingsModule,
  ],
  providers: [
    { provide: SyncfyClient, useFactory: () => new SyncfyClient() },
    BankConnectionsService,
    SyncReviewService,
    SyncReviewResolver,
    BankConnectionsResolver,
    BankConnectionsScheduler,
  ],
})
export class BankConnectionsModule {}
