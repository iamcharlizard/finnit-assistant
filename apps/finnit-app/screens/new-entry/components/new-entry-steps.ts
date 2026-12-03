import type { SimilarTransaction } from '@finnit/core/new-entry/graphql';
import type { PayableOption } from '@finnit/core/recurring/pay';

/** Where "Nuevo movimiento" is. */
export type Step =
  | { name: 'kind' }
  | { name: 'entry' }
  /** `cards`: "Pago a tarjeta de crédito", only cards as the destination. */
  | { name: 'transfer'; cards?: boolean }
  | { name: 'receipt' }
  | { name: 'duplicates'; matches: SimilarTransaction[] }
  /** Saved; it looks like a pending payment: "¿Es el pago de…?". */
  | { name: 'matchAsk'; option: PayableOption; transactionId: string; saved: string };

export type Busy = 'checking' | 'saving' | null;

/**
 * Back within the flow: from the look-alikes to the form, and from a
 * receipt's expense to the camera. On the step a shortcut opened (the
 * "+" already lists the kinds) it closes the sheet instead of showing
 * the kind picker.
 */
export function backTargetOf(
  step: Step,
  action: string | undefined,
  receiptId: string | undefined,
): Step | 'close' | null {
  if (step.name === 'matchAsk') return 'close';
  if (step.name === 'duplicates') return { name: 'entry' };
  if (step.name === 'entry' && (action === 'receipt' || receiptId)) return { name: 'receipt' };
  if (action) return 'close';
  return step.name === 'kind' ? null : { name: 'kind' };
}
