/**
 * What a movement's "⋮" menu asks its detail to do once it opens
 * (`/transaction/[id]?action=…`): the detail owns the sheets and checks.
 */
export const DETAIL_ACTIONS = ['edit', 'convert', 'direction', 'cancel', 'delete'] as const;

export type DetailActionKey = (typeof DETAIL_ACTIONS)[number];

export function parseDetailAction(value: string | string[] | undefined): DetailActionKey | null {
  const raw = Array.isArray(value) ? value[0] : value;
  return DETAIL_ACTIONS.find((action) => action === raw) ?? null;
}
