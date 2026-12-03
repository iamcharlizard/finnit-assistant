import type { DayKey } from '@finnit/core/finance/dates';
import type { PayableOption } from '@finnit/core/recurring/pay';
import type {
  EntryDraft,
  EntryKind,
  TransferDraft,
} from '@finnit/core/new-entry/form';
import type { SimilarTransaction } from '@finnit/core/new-entry/graphql';

export type Step =
  | { name: 'kind' }
  | { name: 'entry' }
  /** `cards`: "Pago a tarjeta de crédito", only cards as the destination. */
  | { name: 'transfer'; cards?: boolean }
  | { name: 'duplicates'; matches: SimilarTransaction[] }
  /** Saved; it looks like a pending payment: "¿Es el pago de…?". */
  | {
      name: 'matchAsk';
      option: PayableOption;
      transactionId: string;
      saved: string;
    }
  /** Receipt capture: pick the photo, upload, read (or why it couldn't). */
  | { name: 'receipt' }
  /** A read receipt that may already be registered. */
  | { name: 'receiptMatch'; matches: SimilarTransaction[] }
  /** A screenshot of the bank's movements: capture, read, review, save. */
  | { name: 'screenshot' }
  | {
      name: 'upload';
      transactionId: string;
      /** A new movement (vs. a receipt added to one that already existed). */
      created: boolean;
    };

export type Busy = null | 'checking' | 'saving';

/** Where a receipt capture started (where "Atrás" goes back to). */
export type CaptureFrom = 'kind' | 'entry';

/** Where "Nuevo movimiento" can start besides the kind step. */
export type NewEntryAction =
  | EntryKind
  | 'cardPayment'
  | 'receipt'
  | 'screenshot';

/** Starting values of a shortcut's form (pay a card, record its interest). */
export interface NewEntryPrefill {
  transfer?: Partial<TransferDraft>;
  entry?: Partial<EntryDraft>;
  /** Paying a card's cycle: its due date (paying later counts for the next). */
  cardDueDate?: DayKey;
  /** "Registrar el gasto" from a scheduled payment: the expense pays it. */
  pays?: { occurrenceId: string; due: DayKey };
}
