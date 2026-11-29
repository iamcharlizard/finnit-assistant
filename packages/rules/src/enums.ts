/**
 * The database enums the rules use, as plain string constants: the same
 * values as Prisma's (`RecurringFrequency.monthly === 'monthly'`), so the
 * API passes its enums in and the apps pass strings, with no Prisma here.
 */

export const TransactionType = {
  income: 'income',
  expense: 'expense',
  transfer: 'transfer',
  adjustment: 'adjustment',
} as const;
export type TransactionType = (typeof TransactionType)[keyof typeof TransactionType];

export const TransactionSource = {
  manual: 'manual',
  imported: 'imported',
  ocr: 'ocr',
  sms: 'sms',
  statement: 'statement',
} as const;
export type TransactionSource = (typeof TransactionSource)[keyof typeof TransactionSource];

export const LoanInterestMode = {
  rate: 'rate',
  total_amount: 'total_amount',
  installment_amount: 'installment_amount',
} as const;
export type LoanInterestMode = (typeof LoanInterestMode)[keyof typeof LoanInterestMode];

export const RecurringFrequency = {
  weekly: 'weekly',
  biweekly: 'biweekly',
  semimonthly: 'semimonthly',
  monthly: 'monthly',
  bimonthly: 'bimonthly',
  quarterly: 'quarterly',
  semiannual: 'semiannual',
  yearly: 'yearly',
} as const;
export type RecurringFrequency = (typeof RecurringFrequency)[keyof typeof RecurringFrequency];

export const RecurringExpenseKind = {
  subscription: 'subscription',
  utility: 'utility',
  loan: 'loan',
  installment: 'installment',
  insurance: 'insurance',
  housing: 'housing',
  membership: 'membership',
  other: 'other',
} as const;
export type RecurringExpenseKind = (typeof RecurringExpenseKind)[keyof typeof RecurringExpenseKind];

export const OccurrenceStatus = {
  upcoming: 'upcoming',
  paid: 'paid',
  skipped: 'skipped',
  missed: 'missed',
} as const;
export type OccurrenceStatus = (typeof OccurrenceStatus)[keyof typeof OccurrenceStatus];

export const ImportedLineKind = {
  charge: 'charge',
  payment: 'payment',
  refund: 'refund',
  fee: 'fee',
  interest: 'interest',
  installment: 'installment',
  deposit: 'deposit',
} as const;
export type ImportedLineKind = (typeof ImportedLineKind)[keyof typeof ImportedLineKind];
