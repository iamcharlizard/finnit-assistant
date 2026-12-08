import type { Prisma } from '@finnit/database';
import type { ShotReviewField } from './screenshot-rules';

/** The scheduled payment a line pays (a real occurrence id). */
export interface LinePays {
  id: string;
  /** Proposed by the app, not picked by the user. */
  suggested: boolean;
}

/**
 * What a line keeps in `ImportedTransaction.raw`: what to check, its place
 * in the screenshot, and what the review adds to the movement it creates
 * (notes, the payment it pays).
 */
export interface LineRaw {
  review: ShotReviewField[];
  index: number;
  notes?: string | null;
  /**
   * undefined: never set (the app may propose one); null: none, chosen by
   * the user (a proposal undone is not proposed again).
   */
  pays?: LinePays | null;
  /** After saving: why linking the payment failed (the movement was saved). */
  payFailed?: 'needsReceiver' | 'failed' | null;
}

export function lineRawOf(raw: Prisma.JsonValue | null): LineRaw {
  const value = (raw ?? {}) as Partial<LineRaw>;
  return { ...value, review: value.review ?? [], index: value.index ?? 0 };
}

/** The app may (re)propose a payment for this line. */
export const mayPropose = (raw: LineRaw) =>
  raw.pays === undefined || raw.pays?.suggested === true;
