/**
 * A credit card cycle's own page (`/accounts/<id>/periods/<cut-off>`), in
 * tabs kept in `?tab=`: its movements, what paid it after the cut-off and
 * the installments of purchases in installments it billed.
 */
export const CARD_PERIOD_TABS = [
  'movements',
  'payments',
  'installments',
] as const;
export type CardPeriodTab = (typeof CARD_PERIOD_TABS)[number];
