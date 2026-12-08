export type CardVariant = 'income' | 'expense' | 'pending' | 'failed';
export type CardStatusVariant =
  | 'completado'
  | 'info'
  | 'pendiente'
  | 'fallida'
  | 'cancelada';
export type CardTone = 'income' | 'expense' | 'transfer';
/** What the movement pays: a recurring payment, a loan's, a purchase in installments. */
export type CardLinkKind = 'recurring' | 'loan' | 'installments';

/** A chip on the card's second line ("Recurrente", "Préstamo", "Meses"). */
export interface CardLink {
  kind: CardLinkKind;
  label: string;
}

export interface TransactionCardRename {
  /** Saves the new name; rejecting keeps the field open. */
  onSave: (name: string) => Promise<void>;
  /** The text the field starts with (defaults to the shown name). */
  value?: string;
  /** Accessible name of the pencil button. */
  editLabel: string;
  /** Accessible name of the field. */
  inputLabel: string;
  maxLength?: number;
}

export const CARD_BG: Record<CardTone, string> = {
  income: 'bg-tone-income',
  expense: 'bg-tone-expense',
  transfer: 'bg-tone-transfer',
};

export const ICON_BG: Record<CardVariant, string> = {
  income: 'bg-income/10 dark:bg-income/20',
  pending: 'bg-track',
  expense: 'bg-expense/8 dark:bg-expense/15',
  failed: 'bg-expense/8 dark:bg-expense/15',
};

export const AMOUNT_COLOR: Record<CardVariant, string> = {
  income: 'text-income',
  pending: 'text-on-surface-variant',
  expense: 'text-expense',
  failed: 'text-expense',
};

export const STATUS_COLOR: Record<CardStatusVariant, string> = {
  completado: 'text-income',
  info: 'text-on-surface-variant',
  pendiente: 'text-on-surface-variant',
  fallida: 'text-expense',
  cancelada: 'text-on-surface-variant',
};
