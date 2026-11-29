-- Rollback for 20261130090000_offline_sync.
-- Drops the sync triggers and functions, SyncTombstone, SyncOperation and the
-- version / syncTxid / clientUpdatedAt columns. The updatedAt columns it added
-- stay (harmless; the migration adds them only when missing). Devices lose
-- their pull cursor and download everything again. Deploy an API image older
-- than this migration first.
-- Usage: psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f scripts/rollbacks/20261130090000_offline_sync.sql
BEGIN;

DROP TRIGGER IF EXISTS "User_sync_tombstone" ON "User";
DROP TRIGGER IF EXISTS "User_sync_bump" ON "User";
DROP FUNCTION IF EXISTS finnit_sync_tombstone_user();
DROP INDEX IF EXISTS "User_syncTxid_idx";
ALTER TABLE "User" DROP COLUMN IF EXISTS "clientUpdatedAt", DROP COLUMN IF EXISTS "syncTxid", DROP COLUMN IF EXISTS "version";

DROP TRIGGER IF EXISTS "Account_sync_tombstone" ON "Account";
DROP TRIGGER IF EXISTS "Account_sync_bump" ON "Account";
DROP FUNCTION IF EXISTS finnit_sync_tombstone_account();
DROP INDEX IF EXISTS "Account_syncTxid_idx";
ALTER TABLE "Account" DROP COLUMN IF EXISTS "clientUpdatedAt", DROP COLUMN IF EXISTS "syncTxid", DROP COLUMN IF EXISTS "version";

DROP TRIGGER IF EXISTS "CreditCardTerms_sync_tombstone" ON "CreditCardTerms";
DROP TRIGGER IF EXISTS "CreditCardTerms_sync_bump" ON "CreditCardTerms";
DROP FUNCTION IF EXISTS finnit_sync_tombstone_creditcardterms();
DROP INDEX IF EXISTS "CreditCardTerms_syncTxid_idx";
ALTER TABLE "CreditCardTerms" DROP COLUMN IF EXISTS "clientUpdatedAt", DROP COLUMN IF EXISTS "syncTxid", DROP COLUMN IF EXISTS "version";

DROP TRIGGER IF EXISTS "Category_sync_tombstone" ON "Category";
DROP TRIGGER IF EXISTS "Category_sync_bump" ON "Category";
DROP FUNCTION IF EXISTS finnit_sync_tombstone_category();
DROP INDEX IF EXISTS "Category_syncTxid_idx";
ALTER TABLE "Category" DROP COLUMN IF EXISTS "clientUpdatedAt", DROP COLUMN IF EXISTS "syncTxid", DROP COLUMN IF EXISTS "version";

DROP TRIGGER IF EXISTS "CategoryHidden_sync_tombstone" ON "CategoryHidden";
DROP TRIGGER IF EXISTS "CategoryHidden_sync_bump" ON "CategoryHidden";
DROP FUNCTION IF EXISTS finnit_sync_tombstone_categoryhidden();
DROP INDEX IF EXISTS "CategoryHidden_syncTxid_idx";
ALTER TABLE "CategoryHidden" DROP COLUMN IF EXISTS "clientUpdatedAt", DROP COLUMN IF EXISTS "syncTxid", DROP COLUMN IF EXISTS "version";

DROP TRIGGER IF EXISTS "CategoryTranslation_sync_tombstone" ON "CategoryTranslation";
DROP TRIGGER IF EXISTS "CategoryTranslation_sync_bump" ON "CategoryTranslation";
DROP FUNCTION IF EXISTS finnit_sync_tombstone_categorytranslation();
DROP INDEX IF EXISTS "CategoryTranslation_syncTxid_idx";
ALTER TABLE "CategoryTranslation" DROP COLUMN IF EXISTS "clientUpdatedAt", DROP COLUMN IF EXISTS "syncTxid", DROP COLUMN IF EXISTS "version";

DROP TRIGGER IF EXISTS "Transaction_sync_tombstone" ON "Transaction";
DROP TRIGGER IF EXISTS "Transaction_sync_bump" ON "Transaction";
DROP FUNCTION IF EXISTS finnit_sync_tombstone_transaction();
DROP INDEX IF EXISTS "Transaction_syncTxid_idx";
ALTER TABLE "Transaction" DROP COLUMN IF EXISTS "clientUpdatedAt", DROP COLUMN IF EXISTS "syncTxid", DROP COLUMN IF EXISTS "version";

DROP TRIGGER IF EXISTS "Transfer_sync_tombstone" ON "Transfer";
DROP TRIGGER IF EXISTS "Transfer_sync_bump" ON "Transfer";
DROP FUNCTION IF EXISTS finnit_sync_tombstone_transfer();
DROP INDEX IF EXISTS "Transfer_syncTxid_idx";
ALTER TABLE "Transfer" DROP COLUMN IF EXISTS "clientUpdatedAt", DROP COLUMN IF EXISTS "syncTxid", DROP COLUMN IF EXISTS "version";

DROP TRIGGER IF EXISTS "TransferSuggestion_sync_tombstone" ON "TransferSuggestion";
DROP TRIGGER IF EXISTS "TransferSuggestion_sync_bump" ON "TransferSuggestion";
DROP FUNCTION IF EXISTS finnit_sync_tombstone_transfersuggestion();
DROP INDEX IF EXISTS "TransferSuggestion_syncTxid_idx";
ALTER TABLE "TransferSuggestion" DROP COLUMN IF EXISTS "clientUpdatedAt", DROP COLUMN IF EXISTS "syncTxid", DROP COLUMN IF EXISTS "version";

DROP TRIGGER IF EXISTS "DuplicateSuggestion_sync_tombstone" ON "DuplicateSuggestion";
DROP TRIGGER IF EXISTS "DuplicateSuggestion_sync_bump" ON "DuplicateSuggestion";
DROP FUNCTION IF EXISTS finnit_sync_tombstone_duplicatesuggestion();
DROP INDEX IF EXISTS "DuplicateSuggestion_syncTxid_idx";
ALTER TABLE "DuplicateSuggestion" DROP COLUMN IF EXISTS "clientUpdatedAt", DROP COLUMN IF EXISTS "syncTxid", DROP COLUMN IF EXISTS "version";

DROP TRIGGER IF EXISTS "MerchantAlias_sync_tombstone" ON "MerchantAlias";
DROP TRIGGER IF EXISTS "MerchantAlias_sync_bump" ON "MerchantAlias";
DROP FUNCTION IF EXISTS finnit_sync_tombstone_merchantalias();
DROP INDEX IF EXISTS "MerchantAlias_syncTxid_idx";
ALTER TABLE "MerchantAlias" DROP COLUMN IF EXISTS "clientUpdatedAt", DROP COLUMN IF EXISTS "syncTxid", DROP COLUMN IF EXISTS "version";

DROP TRIGGER IF EXISTS "MerchantRule_sync_tombstone" ON "MerchantRule";
DROP TRIGGER IF EXISTS "MerchantRule_sync_bump" ON "MerchantRule";
DROP FUNCTION IF EXISTS finnit_sync_tombstone_merchantrule();
DROP INDEX IF EXISTS "MerchantRule_syncTxid_idx";
ALTER TABLE "MerchantRule" DROP COLUMN IF EXISTS "clientUpdatedAt", DROP COLUMN IF EXISTS "syncTxid", DROP COLUMN IF EXISTS "version";

DROP TRIGGER IF EXISTS "MerchantTaxId_sync_tombstone" ON "MerchantTaxId";
DROP TRIGGER IF EXISTS "MerchantTaxId_sync_bump" ON "MerchantTaxId";
DROP FUNCTION IF EXISTS finnit_sync_tombstone_merchanttaxid();
DROP INDEX IF EXISTS "MerchantTaxId_syncTxid_idx";
ALTER TABLE "MerchantTaxId" DROP COLUMN IF EXISTS "clientUpdatedAt", DROP COLUMN IF EXISTS "syncTxid", DROP COLUMN IF EXISTS "version";

DROP TRIGGER IF EXISTS "Attachment_sync_tombstone" ON "Attachment";
DROP TRIGGER IF EXISTS "Attachment_sync_bump" ON "Attachment";
DROP FUNCTION IF EXISTS finnit_sync_tombstone_attachment();
DROP INDEX IF EXISTS "Attachment_syncTxid_idx";
ALTER TABLE "Attachment" DROP COLUMN IF EXISTS "clientUpdatedAt", DROP COLUMN IF EXISTS "syncTxid", DROP COLUMN IF EXISTS "version";

DROP TRIGGER IF EXISTS "RecurringExpense_sync_tombstone" ON "RecurringExpense";
DROP TRIGGER IF EXISTS "RecurringExpense_sync_bump" ON "RecurringExpense";
DROP FUNCTION IF EXISTS finnit_sync_tombstone_recurringexpense();
DROP INDEX IF EXISTS "RecurringExpense_syncTxid_idx";
ALTER TABLE "RecurringExpense" DROP COLUMN IF EXISTS "clientUpdatedAt", DROP COLUMN IF EXISTS "syncTxid", DROP COLUMN IF EXISTS "version";

DROP TRIGGER IF EXISTS "RecurringOccurrence_sync_tombstone" ON "RecurringOccurrence";
DROP TRIGGER IF EXISTS "RecurringOccurrence_sync_bump" ON "RecurringOccurrence";
DROP FUNCTION IF EXISTS finnit_sync_tombstone_recurringoccurrence();
DROP INDEX IF EXISTS "RecurringOccurrence_syncTxid_idx";
ALTER TABLE "RecurringOccurrence" DROP COLUMN IF EXISTS "clientUpdatedAt", DROP COLUMN IF EXISTS "syncTxid", DROP COLUMN IF EXISTS "version";

DROP TRIGGER IF EXISTS "RecurringEssentialProfile_sync_tombstone" ON "RecurringEssentialProfile";
DROP TRIGGER IF EXISTS "RecurringEssentialProfile_sync_bump" ON "RecurringEssentialProfile";
DROP FUNCTION IF EXISTS finnit_sync_tombstone_recurringessentialprofile();
DROP INDEX IF EXISTS "RecurringEssentialProfile_syncTxid_idx";
ALTER TABLE "RecurringEssentialProfile" DROP COLUMN IF EXISTS "clientUpdatedAt", DROP COLUMN IF EXISTS "syncTxid", DROP COLUMN IF EXISTS "version";

DROP TRIGGER IF EXISTS "RecurringSuggestionState_sync_tombstone" ON "RecurringSuggestionState";
DROP TRIGGER IF EXISTS "RecurringSuggestionState_sync_bump" ON "RecurringSuggestionState";
DROP FUNCTION IF EXISTS finnit_sync_tombstone_recurringsuggestionstate();
DROP INDEX IF EXISTS "RecurringSuggestionState_syncTxid_idx";
ALTER TABLE "RecurringSuggestionState" DROP COLUMN IF EXISTS "clientUpdatedAt", DROP COLUMN IF EXISTS "syncTxid", DROP COLUMN IF EXISTS "version";

DROP TRIGGER IF EXISTS "Budget_sync_tombstone" ON "Budget";
DROP TRIGGER IF EXISTS "Budget_sync_bump" ON "Budget";
DROP FUNCTION IF EXISTS finnit_sync_tombstone_budget();
DROP INDEX IF EXISTS "Budget_syncTxid_idx";
ALTER TABLE "Budget" DROP COLUMN IF EXISTS "clientUpdatedAt", DROP COLUMN IF EXISTS "syncTxid", DROP COLUMN IF EXISTS "version";

DROP TRIGGER IF EXISTS "BUDGET_CATEGORY_sync_tombstone" ON "BUDGET_CATEGORY";
DROP TRIGGER IF EXISTS "BUDGET_CATEGORY_sync_bump" ON "BUDGET_CATEGORY";
DROP FUNCTION IF EXISTS finnit_sync_tombstone_budget_category();
DROP INDEX IF EXISTS "BUDGET_CATEGORY_syncTxid_idx";
ALTER TABLE "BUDGET_CATEGORY" DROP COLUMN IF EXISTS "clientUpdatedAt", DROP COLUMN IF EXISTS "syncTxid", DROP COLUMN IF EXISTS "version";

DROP TRIGGER IF EXISTS "Goal_sync_tombstone" ON "Goal";
DROP TRIGGER IF EXISTS "Goal_sync_bump" ON "Goal";
DROP FUNCTION IF EXISTS finnit_sync_tombstone_goal();
DROP INDEX IF EXISTS "Goal_syncTxid_idx";
ALTER TABLE "Goal" DROP COLUMN IF EXISTS "clientUpdatedAt", DROP COLUMN IF EXISTS "syncTxid", DROP COLUMN IF EXISTS "version";

DROP TRIGGER IF EXISTS "GoalContribution_sync_tombstone" ON "GoalContribution";
DROP TRIGGER IF EXISTS "GoalContribution_sync_bump" ON "GoalContribution";
DROP FUNCTION IF EXISTS finnit_sync_tombstone_goalcontribution();
DROP INDEX IF EXISTS "GoalContribution_syncTxid_idx";
ALTER TABLE "GoalContribution" DROP COLUMN IF EXISTS "clientUpdatedAt", DROP COLUMN IF EXISTS "syncTxid", DROP COLUMN IF EXISTS "version";

DROP TRIGGER IF EXISTS "Debt_sync_tombstone" ON "Debt";
DROP TRIGGER IF EXISTS "Debt_sync_bump" ON "Debt";
DROP FUNCTION IF EXISTS finnit_sync_tombstone_debt();
DROP INDEX IF EXISTS "Debt_syncTxid_idx";
ALTER TABLE "Debt" DROP COLUMN IF EXISTS "clientUpdatedAt", DROP COLUMN IF EXISTS "syncTxid", DROP COLUMN IF EXISTS "version";

DROP TRIGGER IF EXISTS "Contact_sync_tombstone" ON "Contact";
DROP TRIGGER IF EXISTS "Contact_sync_bump" ON "Contact";
DROP FUNCTION IF EXISTS finnit_sync_tombstone_contact();
DROP INDEX IF EXISTS "Contact_syncTxid_idx";
ALTER TABLE "Contact" DROP COLUMN IF EXISTS "clientUpdatedAt", DROP COLUMN IF EXISTS "syncTxid", DROP COLUMN IF EXISTS "version";

DROP TRIGGER IF EXISTS "DebtCharge_sync_tombstone" ON "DebtCharge";
DROP TRIGGER IF EXISTS "DebtCharge_sync_bump" ON "DebtCharge";
DROP FUNCTION IF EXISTS finnit_sync_tombstone_debtcharge();
DROP INDEX IF EXISTS "DebtCharge_syncTxid_idx";
ALTER TABLE "DebtCharge" DROP COLUMN IF EXISTS "clientUpdatedAt", DROP COLUMN IF EXISTS "syncTxid", DROP COLUMN IF EXISTS "version";

DROP TRIGGER IF EXISTS "DebtPayment_sync_tombstone" ON "DebtPayment";
DROP TRIGGER IF EXISTS "DebtPayment_sync_bump" ON "DebtPayment";
DROP FUNCTION IF EXISTS finnit_sync_tombstone_debtpayment();
DROP INDEX IF EXISTS "DebtPayment_syncTxid_idx";
ALTER TABLE "DebtPayment" DROP COLUMN IF EXISTS "clientUpdatedAt", DROP COLUMN IF EXISTS "syncTxid", DROP COLUMN IF EXISTS "version";

DROP TRIGGER IF EXISTS "DebtPaymentAllocation_sync_tombstone" ON "DebtPaymentAllocation";
DROP TRIGGER IF EXISTS "DebtPaymentAllocation_sync_bump" ON "DebtPaymentAllocation";
DROP FUNCTION IF EXISTS finnit_sync_tombstone_debtpaymentallocation();
DROP INDEX IF EXISTS "DebtPaymentAllocation_syncTxid_idx";
ALTER TABLE "DebtPaymentAllocation" DROP COLUMN IF EXISTS "clientUpdatedAt", DROP COLUMN IF EXISTS "syncTxid", DROP COLUMN IF EXISTS "version";

DROP TRIGGER IF EXISTS "Notification_sync_tombstone" ON "Notification";
DROP TRIGGER IF EXISTS "Notification_sync_bump" ON "Notification";
DROP FUNCTION IF EXISTS finnit_sync_tombstone_notification();
DROP INDEX IF EXISTS "Notification_syncTxid_idx";
ALTER TABLE "Notification" DROP COLUMN IF EXISTS "clientUpdatedAt", DROP COLUMN IF EXISTS "syncTxid", DROP COLUMN IF EXISTS "version";

DROP TRIGGER IF EXISTS "Tag_sync_tombstone" ON "Tag";
DROP TRIGGER IF EXISTS "Tag_sync_bump" ON "Tag";
DROP FUNCTION IF EXISTS finnit_sync_tombstone_tag();
DROP INDEX IF EXISTS "Tag_syncTxid_idx";
ALTER TABLE "Tag" DROP COLUMN IF EXISTS "clientUpdatedAt", DROP COLUMN IF EXISTS "syncTxid", DROP COLUMN IF EXISTS "version";

DROP TRIGGER IF EXISTS "TransactionTag_sync_tombstone" ON "TransactionTag";
DROP TRIGGER IF EXISTS "TransactionTag_sync_bump" ON "TransactionTag";
DROP FUNCTION IF EXISTS finnit_sync_tombstone_transactiontag();
DROP INDEX IF EXISTS "TransactionTag_syncTxid_idx";
ALTER TABLE "TransactionTag" DROP COLUMN IF EXISTS "clientUpdatedAt", DROP COLUMN IF EXISTS "syncTxid", DROP COLUMN IF EXISTS "version";

DROP TRIGGER IF EXISTS "BankConnection_sync_tombstone" ON "BankConnection";
DROP TRIGGER IF EXISTS "BankConnection_sync_bump" ON "BankConnection";
DROP FUNCTION IF EXISTS finnit_sync_tombstone_bankconnection();
DROP INDEX IF EXISTS "BankConnection_syncTxid_idx";
ALTER TABLE "BankConnection" DROP COLUMN IF EXISTS "clientUpdatedAt", DROP COLUMN IF EXISTS "syncTxid", DROP COLUMN IF EXISTS "version";

DROP TRIGGER IF EXISTS "LinkedAccount_sync_tombstone" ON "LinkedAccount";
DROP TRIGGER IF EXISTS "LinkedAccount_sync_bump" ON "LinkedAccount";
DROP FUNCTION IF EXISTS finnit_sync_tombstone_linkedaccount();
DROP INDEX IF EXISTS "LinkedAccount_syncTxid_idx";
ALTER TABLE "LinkedAccount" DROP COLUMN IF EXISTS "clientUpdatedAt", DROP COLUMN IF EXISTS "syncTxid", DROP COLUMN IF EXISTS "version";

DROP TRIGGER IF EXISTS "StatementImport_sync_tombstone" ON "StatementImport";
DROP TRIGGER IF EXISTS "StatementImport_sync_bump" ON "StatementImport";
DROP FUNCTION IF EXISTS finnit_sync_tombstone_statementimport();
DROP INDEX IF EXISTS "StatementImport_syncTxid_idx";
ALTER TABLE "StatementImport" DROP COLUMN IF EXISTS "clientUpdatedAt", DROP COLUMN IF EXISTS "syncTxid", DROP COLUMN IF EXISTS "version";

DROP TRIGGER IF EXISTS "ReceiptImport_sync_tombstone" ON "ReceiptImport";
DROP TRIGGER IF EXISTS "ReceiptImport_sync_bump" ON "ReceiptImport";
DROP FUNCTION IF EXISTS finnit_sync_tombstone_receiptimport();
DROP INDEX IF EXISTS "ReceiptImport_syncTxid_idx";
ALTER TABLE "ReceiptImport" DROP COLUMN IF EXISTS "clientUpdatedAt", DROP COLUMN IF EXISTS "syncTxid", DROP COLUMN IF EXISTS "version";

DROP TRIGGER IF EXISTS "ScreenshotImport_sync_tombstone" ON "ScreenshotImport";
DROP TRIGGER IF EXISTS "ScreenshotImport_sync_bump" ON "ScreenshotImport";
DROP FUNCTION IF EXISTS finnit_sync_tombstone_screenshotimport();
DROP INDEX IF EXISTS "ScreenshotImport_syncTxid_idx";
ALTER TABLE "ScreenshotImport" DROP COLUMN IF EXISTS "clientUpdatedAt", DROP COLUMN IF EXISTS "syncTxid", DROP COLUMN IF EXISTS "version";

DROP FUNCTION IF EXISTS finnit_sync_bump();
DROP TABLE IF EXISTS "SyncOperation";
DROP TABLE IF EXISTS "SyncTombstone";
DELETE FROM "_prisma_migrations" WHERE "migration_name" = '20261130090000_offline_sync';
COMMIT;
