/**
 * Every feature module of the API, in the order Nest instantiates them
 * (lifecycle hooks such as onModuleInit run in this order, so append new
 * modules at the end unless one must start before another).
 * AppModule adds the global ones (GraphQL, schedule, throttling, Prisma).
 */
import { AccountDeletionModule } from './account-deletion/account-deletion.module';
import { AccountsModule } from './accounts/accounts.module';
import { ApiDocsModule } from './api-docs/api-docs.module';
import { AdminModule } from './admin/admin.module';
import { AiModule } from './ai/ai.module';
import { AuthModule } from './auth/auth.module';
import { BankConnectionsModule } from './bank-connections/bank-connections.module';
import { BudgetsModule } from './budgets/budgets.module';
import { CategoriesModule } from './categories/categories.module';
import { CategorizationModule } from './categorization/categorization.module';
import { ContactsModule } from './contacts/contacts.module';
import { CreditCardsModule } from './credit-cards/credit-cards.module';
import { DebtsModule } from './debts/debts.module';
import { DuplicatesModule } from './duplicates/duplicates.module';
import { GlobalSettingsModule } from './global-settings/global-settings.module';
import { GoalsModule } from './goals/goals.module';
import { NotificationsModule } from './notifications/notifications.module';
import { PrivacyModule } from './privacy/privacy.module';
import { PushModule } from './push/push.module';
import { ReceiptsModule } from './receipts/receipts.module';
import { RecurringExpensesModule } from './recurring-expenses/recurring-expenses.module';
import { ReportsModule } from './reports/reports.module';
import { ScreenshotsModule } from './screenshots/screenshots.module';
import { StatementsModule } from './statements/statements.module';
import { SupportModule } from './support/support.module';
import { SyncModule } from './sync/sync.module';
import { TransactionsModule } from './transactions/transactions.module';
import { TransfersModule } from './transfers/transfers.module';
import { UsersModule } from './users.module';
import { WaitlistModule } from './waitlist/waitlist.module';
import { ApiKeysModule } from './api-keys/api-keys.module';
import { DeveloperApiModule } from './developer-api/developer-api.module';
import { FeatureFlagsModule } from './feature-flags/feature-flags.module';
import { FinancialHealthModule } from './financial-health/financial-health.module';
import { AdvisorModule } from './advisor/advisor.module';
import { OnboardingModule } from './onboarding/onboarding.module';
import { ExchangeRatesModule } from './exchange-rates/exchange-rates.module';

export const FEATURE_MODULES = [
  AuthModule,
  UsersModule,
  AccountsModule,
  CategoriesModule,
  TransactionsModule,
  TransfersModule,
  DuplicatesModule,
  CreditCardsModule,
  BudgetsModule,
  GoalsModule,
  ContactsModule,
  DebtsModule,
  NotificationsModule,
  ReportsModule,
  RecurringExpensesModule,
  StatementsModule,
  AiModule,
  AdminModule,
  GlobalSettingsModule,
  BankConnectionsModule,
  CategorizationModule,
  PrivacyModule,
  ReceiptsModule,
  ScreenshotsModule,
  WaitlistModule,
  SyncModule,
  AccountDeletionModule,
  PushModule,
  SupportModule,
  ApiDocsModule,
  ApiKeysModule,
  DeveloperApiModule,
  FeatureFlagsModule,
  FinancialHealthModule,
  AdvisorModule,
  OnboardingModule,
  ExchangeRatesModule,
];
