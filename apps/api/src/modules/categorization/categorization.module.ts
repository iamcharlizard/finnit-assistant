import { Module } from '@nestjs/common';
import { AiModule } from '../ai/ai.module';
import { PrivacyModule } from '../privacy/privacy.module';
import { RecurringExpensesModule } from '../recurring-expenses/recurring-expenses.module';
import { CategorizationResolver } from './categorization.resolver';
import { CategorizationService } from './categorization.service';
import { EntrySuggestionResolver } from './entry-suggestion.resolver';
import { EntrySuggestionService } from './entry-suggestion.service';
import { MerchantAliasesResolver } from './merchant-aliases.resolver';
import { MerchantAliasesService } from './merchant-aliases.service';
import { AliasPatternService } from './alias-pattern.service';
import { MerchantRulesService } from './merchant-rules.service';

/** Merchant aliases (feature 17), merchant rules, category suggestions (feature 16) and the new movement form's suggestions. */
@Module({
  imports: [AiModule, PrivacyModule, RecurringExpensesModule],
  providers: [
    MerchantAliasesService,
    MerchantAliasesResolver,
    AliasPatternService,
    MerchantRulesService,
    CategorizationService,
    CategorizationResolver,
    EntrySuggestionService,
    EntrySuggestionResolver,
  ],
  exports: [
    MerchantAliasesService,
    MerchantRulesService,
    CategorizationService,
  ],
})
export class CategorizationModule {}
