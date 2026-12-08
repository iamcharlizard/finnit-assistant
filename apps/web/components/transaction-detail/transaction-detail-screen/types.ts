import type { LucideIcon } from 'lucide-react';

/** The dialog the detail has open, if any. */
export type DetailDialog =
  | 'edit'
  | 'convert'
  | 'cardPayment'
  | 'linkLoan'
  /** "Desligar del préstamo" of the scheduled payment with this id. */
  | `unlinkLoan:${string}`
  | 'linkRecurring'
  | 'linkCardInstallment'
  | 'newCardInstallment'
  | 'linkInstallmentsReversal'
  | 'newReversalPlan'
  | 'merge'
  | 'direction'
  | null;

/** One entry of the "⋯" menu. */
export interface DetailAction {
  key: string;
  label: string;
  icon: LucideIcon;
  run: () => void;
  disabled?: boolean;
  destructive?: boolean;
}
