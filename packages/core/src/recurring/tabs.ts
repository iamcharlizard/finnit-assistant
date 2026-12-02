/**
 * Screens with tabs kept in `?tab=` (no navigation): "Pagos" (the payments
 * with their calendar, the recurring expenses, the suggestions and the
 * summary with charts), "Cuentas y tarjetas" (balances and analytics) and a
 * credit card's page.
 */
export const PAYMENTS_TABS = [
  'payments',
  'recurring',
  'suggestions',
  'summary',
] as const;
export type PaymentsTab = (typeof PAYMENTS_TABS)[number];

/** "Cuentas y tarjetas" with every account together. */
export const ACCOUNTS_TABS = ['summary', 'analytics'] as const;
export type AccountsTab = (typeof ACCOUNTS_TABS)[number];

/** A credit card's own page. */
export const CARD_TABS = ['summary', 'movements', 'plans'] as const;
export type CardTab = (typeof CARD_TABS)[number];

/** `?tab=` → one of `tabs`; anything else is the first (the default). */
export function parseTab<T extends string>(
  tabs: readonly [T, ...T[]],
  value: string | string[] | undefined,
): T {
  return typeof value === 'string' &&
    (tabs as readonly string[]).includes(value)
    ? (value as T)
    : tabs[0];
}

/** `search` (e.g. "?view=week&date=…") with `tab` set; the default is left out. */
export function withTab<T extends string>(
  tabs: readonly [T, ...T[]],
  search: string,
  tab: T,
): string {
  const params = new URLSearchParams(search);
  if (tab === tabs[0]) params.delete('tab');
  else params.set('tab', tab);
  const query = params.toString();
  return query ? `?${query}` : '';
}

/**
 * The old screens' tabs, for their links: "Pagos recurrentes" (list,
 * suggestions, analytics) and "Calendario" (calendar, summary). Analytics
 * moved to Análisis (`null`).
 */
export function paymentsTabOf(
  oldTab: string | null | undefined,
): PaymentsTab | null {
  switch (oldTab) {
    case 'list':
      return 'recurring';
    case 'suggestions':
      return 'suggestions';
    case 'summary':
      return 'summary';
    case 'analytics':
      return null;
    default:
      return 'payments';
  }
}
