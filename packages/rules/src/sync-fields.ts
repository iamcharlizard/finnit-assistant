/**
 * The fields a user edits, per synced table. Only these can make an
 * offline change conflict: when the row moved on the server but none of
 * them changed (a balance, a suggestion, a status the scheduler set), the
 * device's edit applies without asking.
 */
export const USER_FIELDS: Record<string, readonly string[]> = {
  Transaction: [
    'accountId',
    'categoryId',
    'type',
    'amount',
    'txnDate',
    'description',
    'merchantName',
    'notes',
    'isPending',
    'inProcess',
    'aliasName',
    'isPrivate',
    'cancelledAt',
  ],
  Account: ['name', 'type', 'archived', 'includeInTotal', 'metadata'],
  Category: ['name', 'parentId', 'kind', 'icon', 'color', 'sortOrder', 'excludeFromTotals'],
  Transfer: ['amount', 'fromTxnId', 'toTxnId'],
  MerchantAlias: ['pattern', 'displayName', 'categoryId', 'isPrivate', 'priority', 'active', 'transferAccountId', 'direction'],
  Contact: ['name'],
  Debt: [
    'name',
    'description',
    'kind',
    'principal',
    'interestRateAnnual',
    'minPaymentAmount',
    'startDate',
    'dueDate',
    'linkedAccountId',
    'lenderName',
    'lenderContactId',
    'lendingMethod',
    'paymentFrequency',
    'installmentsTotal',
    'installmentAmount',
    'totalToRepay',
    'interestMode',
    'includesVat',
    'openingFee',
    'periodicFee',
    'purposeCategoryId',
    'depositAddsToBalance',
    'reversalTransactionId',
  ],
  DebtCharge: [
    'date',
    'description',
    'principal',
    'totalToRepay',
    'installments',
    'installmentsPaid',
    'firstPaymentDate',
    'interestMode',
    'interestRateAnnual',
    'includesVat',
    'destination',
    'depositAddsToBalance',
    'purposeCategoryId',
    'lendingMethod',
  ],
  DebtChargeInstallment: ['dueDate', 'amount'],
  DebtPayment: ['amount', 'date', 'transactionId'],
  RecurringExpense: [
    'name',
    'kind',
    'trackingMode',
    'frequency',
    'interval',
    'startDate',
    'endDate',
    'amount',
    'isVariableAmount',
    'accountId',
    'categoryId',
    'merchantPattern',
    'installmentsTotal',
    'active',
    'notes',
    'originalAmount',
    'originalCurrency',
  ],
  // Its status is left out: the daily job marks payments missed, and paying
  // one twice is refused by the API's own rule ("already marked as paid").
  RecurringOccurrence: ['dueDate', 'expectedAmount', 'transactionId'],
  Budget: ['amountTotal', 'currency'],
  // currentAmount is left out: contributions move it (and add up).
  Goal: ['name', 'targetAmount', 'dueDate', 'currency'],
  GoalContribution: ['amount', 'date', 'transactionId'],
  BUDGET_CATEGORY: ['categoryId', 'capAmount'],
  CreditCardTerms: ['statementDay', 'paymentDueDay', 'interestRateAnnual', 'gracePeriodDays', 'minPaymentRule'],
  MerchantRule: ['pattern', 'categoryId'],
  TransferSuggestion: ['status', 'counterpartAccountId'],
  RecurringMatchSuggestion: ['status'],
  Notification: ['status'],
  Tag: ['name', 'color'],
};

/** Columns that never make a conflict: bookkeeping, not what anyone edits. */
const BOOKKEEPING = new Set(['id', 'userId', 'version', 'syncTxid', 'updatedAt', 'createdAt', 'clientUpdatedAt']);

/** The user-edited fields that differ between two versions of a row. */
export function changedUserFields(
  entity: string,
  a: Record<string, unknown>,
  b: Record<string, unknown>,
): string[] {
  const fields =
    USER_FIELDS[entity] ?? Object.keys({ ...a, ...b }).filter((field) => !BOOKKEEPING.has(field));
  return fields.filter((field) => JSON.stringify(a[field] ?? null) !== JSON.stringify(b[field] ?? null));
}
