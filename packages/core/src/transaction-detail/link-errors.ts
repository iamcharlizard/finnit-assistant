import { GraphqlRequestError } from '@finnit/core/graphql/request';
import type { Translate } from '@finnit/core/i18n/translator';

/**
 * Why the API refused to link a movement to a payment (its
 * `extensions.reason` with code CONFLICT, see LinkConflictError): the
 * movement already pays something, the payment already has a movement, or
 * the purchase in installments already has its charge.
 */
export const LINK_CONFLICT_REASONS = [
  'movementAlreadyLinked',
  'paymentAlreadyLinked',
  'purchaseAlreadyLinked',
] as const;

export type LinkConflictReason = (typeof LINK_CONFLICT_REASONS)[number];

export type LinkErrorKey = `transaction.linkErrors.${LinkConflictReason}`;

// Older APIs gave no reason: their English messages.
const BY_MESSAGE: [RegExp, LinkConflictReason][] = [
  [/already has its (charge|reversal)/i, 'purchaseAlreadyLinked'],
  [/installments are already linked/i, 'purchaseAlreadyLinked'],
  [
    /already linked to a movement|already has its movement/i,
    'paymentAlreadyLinked',
  ],
  [
    /already pays (something else|another recurring)|already the (purchase|reversal) of another/i,
    'movementAlreadyLinked',
  ],
];

const isReason = (value: unknown): value is LinkConflictReason =>
  (LINK_CONFLICT_REASONS as readonly unknown[]).includes(value);

/** The error itself, or the API error a wrapper (PaymentLinkError) carries in `reason`. */
function causeOf(error: unknown): unknown {
  const reason = (error as { reason?: unknown } | null)?.reason;
  return reason && typeof reason === 'object' ? reason : error;
}

/** Message key for a link refused because something is linked already; null for any other error. */
export function linkErrorKey(error: unknown): LinkErrorKey | null {
  const cause = causeOf(error);
  if (cause instanceof GraphqlRequestError && isReason(cause.reason)) {
    return `transaction.linkErrors.${cause.reason}`;
  }
  const message = (cause as { message?: string } | null)?.message ?? '';
  const known = BY_MESSAGE.find(([pattern]) => pattern.test(message));
  return known ? `transaction.linkErrors.${known[1]}` : null;
}

/**
 * Text for a failed link or unlink, always in the user's language: what
 * `fallback` (the area's error mapper, which knows the link reasons) says,
 * except the API's raw (English) message: the reason's text, else a
 * generic one.
 */
export function linkErrorMessage(
  error: unknown,
  t: Translate,
  fallback: (error: unknown, t: Translate) => string,
): string {
  const text = fallback(error, t);
  const cause = causeOf(error);
  const raw =
    cause instanceof GraphqlRequestError && cause.fromApi
      ? cause.message
      : null;
  if (!raw || !text.includes(raw)) return text;
  const key = linkErrorKey(error);
  return t(key ?? 'transaction.linkErrors.failed');
}
