import { Module } from '@nestjs/common';
import { AiModule } from '../ai/ai.module';
import { DebtsModule } from '../debts/debts.module';
import { OcrModule } from '../ocr/ocr.module';
import { RecurringExpensesModule } from '../recurring-expenses/recurring-expenses.module';
import { StatementsModule } from '../statements/statements.module';
import { StorageModule } from '../storage/storage.module';
import { ScreenshotPaymentsService } from './screenshot-payments.service';
import { ScreenshotsController } from './screenshots.controller';
import { ScreenshotsResolver } from './screenshots.resolver';
import { ScreenshotsService } from './screenshots.service';

/** Screenshots of a bank app's movement list → movements (docs/architecture/document-ocr.md). */
@Module({
  imports: [
    AiModule,
    DebtsModule,
    OcrModule,
    RecurringExpensesModule,
    StatementsModule,
    StorageModule,
  ],
  controllers: [ScreenshotsController],
  providers: [
    ScreenshotsService,
    ScreenshotPaymentsService,
    ScreenshotsResolver,
  ],
})
export class ScreenshotsModule {}
