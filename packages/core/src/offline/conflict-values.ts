import { formatMoney } from '../finance/money';
import type { Locale } from '../i18n/locales';

/** Fields that hold money (shown in the row's currency). */
export const CONFLICT_MONEY_FIELDS: ReadonlySet<string> = new Set([
  'amount',
  'amountTotal',
  'balanceCurrent',
  'capAmount',
  'expectedAmount',
  'installmentAmount',
  'minPaymentAmount',
  'openingFee',
  'periodicFee',
  'principal',
  'targetAmount',
  'totalToRepay',
]);

/** Fields that name another row (by entity): shown by its name. */
export const CONFLICT_REFERENCES: Readonly<Record<string, string>> = {
  accountId: 'Account',
  linkedAccountId: 'Account',
  transferAccountId: 'Account',
  counterpartAccountId: 'Account',
  categoryId: 'Category',
  parentId: 'Category',
  purposeCategoryId: 'Category',
  lenderContactId: 'Contact',
};

/** "29 nov 2026, 15:42" in Mexico City: when a change was saved or synced. */
export function syncTime(iso: string, locale: Locale): string {
  return new Intl.DateTimeFormat(locale, {
    dateStyle: 'medium',
    timeStyle: 'short',
    timeZone: 'America/Mexico_City',
  }).format(new Date(iso));
}

/** The words a conflict's values may need, in the app's language. */
export interface ConflictValueLabels {
  none: string;
  yes: string;
  no: string;
  objectFields: (count: number) => string;
}

/**
 * One version's value of a conflicting field, as the user reads it: money
 * in the row's currency, references by name, days, times, yes/no.
 */
export function conflictValueText(
  field: string,
  value: unknown,
  context: {
    /** Names of the rows the references point at, by id. */
    names: Readonly<Record<string, string>>;
    currency: string;
    locale: Locale;
    labels: ConflictValueLabels;
  },
): string {
  const { names, currency, locale, labels } = context;
  if (value === null || value === undefined || value === '') return labels.none;
  if (typeof value === 'boolean') return value ? labels.yes : labels.no;
  if (CONFLICT_REFERENCES[field] && typeof value === 'string') return names[value] ?? labels.none;
  if (CONFLICT_MONEY_FIELDS.has(field) && !Number.isNaN(Number(value))) {
    return formatMoney(Number(value), currency, locale);
  }
  if (typeof value === 'string' && /^\d{4}-\d{2}-\d{2}T00:00:00(\.000)?Z$/.test(value)) {
    // A day (stored at midnight UTC): the day itself, not a time in Mexico City.
    return new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeZone: 'UTC' }).format(new Date(value));
  }
  if (typeof value === 'string' && /^\d{4}-\d{2}-\d{2}T/.test(value)) return syncTime(value, locale);
  if (typeof value === 'object') return labels.objectFields(Object.keys(value as object).length);
  return String(value);
}
