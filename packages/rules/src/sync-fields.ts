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
    'loanType',
    'principal',
    'interestRateAnnual',
    'interestMode',
    'termMonths',
    'frequency',
    'firstPaymentDate',
    'lenderName',
    'lenderContactId',
    'openingFee',
    'periodicFee',
    'includesVat',
  ],
  RecurringExpense: ['name', 'amount', 'frequency', 'dueDay', 'startDate', 'endDate', 'accountId', 'categoryId', 'kind', 'paymentMode', 'active'],
  RecurringOccurrence: ['dueDate', 'amount', 'status', 'transactionId'],
  Budget: ['name', 'amount', 'period', 'startDate', 'endDate'],
  Goal: ['name', 'targetAmount', 'targetDate', 'priority'],
};

/** The user-edited fields that differ between two versions of a row. */
export function changedUserFields(
  entity: string,
  a: Record<string, unknown>,
  b: Record<string, unknown>,
): string[] {
  const fields = USER_FIELDS[entity] ?? Object.keys({ ...a, ...b });
  return fields.filter((field) => JSON.stringify(a[field] ?? null) !== JSON.stringify(b[field] ?? null));
}
