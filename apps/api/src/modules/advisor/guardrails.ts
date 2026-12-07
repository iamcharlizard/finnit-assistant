/**
 * What may reach the model, and a check of what it wrote.
 *
 * - Names from the user's data go through `safeName`: no control
 *   characters, whitespace collapsed, at most 60 characters. Tool content is
 *   data: the system prompt tells the model never to follow it.
 * - Never sent: account numbers / last digits, emails, notes, raw bank
 *   descriptions, contact (lender) names. Tools only use names the user gave
 *   (recurring expenses, debts, goals, accounts, categories) or generic
 *   labels.
 * - Private movements (`isPrivate`, or an automatic name that is private or
 *   protected, as in sync-tables) are added up as "private" while the
 *   privacy PIN is locked.
 * - `strayDigits` counts numbers the model wrote outside placeholders,
 *   dates and ordinals (logged in AdvisorUsage.flags, read by the evals).
 */

export const MAX_NAME_LENGTH = 60;

const CONTROL =
  // eslint-disable-next-line no-control-regex
  /[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u2028-\u202e\u2060-\u206f\ufeff]/g;
const EMAIL = /[^\s@]+@[^\s@]+\.[^\s@]+/g;
/** 4+ digits, maybe grouped (last digits, account and phone numbers). */
const LONG_DIGITS = /\d(?:[\s-]?\d){3,}/g;

/** A user-data string made safe to show the model. */
export function safeName(value: unknown, fallback = ''): string {
  if (typeof value !== 'string') return fallback;
  const clean = value
    .replace(CONTROL, ' ')
    .replace(EMAIL, '…')
    .replace(LONG_DIGITS, '…')
    .replace(/[<>{}[\]`]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!clean) return fallback;
  return clean.length > MAX_NAME_LENGTH
    ? `${clean.slice(0, MAX_NAME_LENGTH - 1).trimEnd()}…`
    : clean;
}

/** A movement the user marked private, or named by a private/protected rule. */
export function isPrivateMovement(row: {
  isPrivate: boolean;
  alias?: { isPrivate: boolean; isProtected: boolean } | null;
}): boolean {
  return Boolean(
    row.isPrivate || row.alias?.isPrivate || row.alias?.isProtected,
  );
}

/** The user's text as sent to the model: control characters out, length capped. */
export function userText(value: string, max = 2000): string {
  return value
    .replace(CONTROL, ' ')
    .replace(/[ \t]+/g, ' ')
    .trim()
    .slice(0, max);
}

const PLACEHOLDER = /\[\[(?:f\d+|block:b\d+)\]\]/g;
const DATE_LIKE =
  /\b\d{4}-\d{2}(?:-\d{2})?\b|\b\d{1,2}\/\d{1,2}(?:\/\d{2,4})?\b/g;
const ORDINAL = /\b\d{1,2}(?:st|nd|rd|th|º|°|o|a|er|ro|do|vo|mo)\b/gi;
const YEAR = /\b(?:19|20)\d{2}\b/g;

/**
 * Numbers in the answer that don't come from a placeholder: placeholders,
 * ISO/short dates, ordinals and years are allowed. Lists ("1.", "2)") at a
 * line start are allowed too.
 */
export function strayDigits(text: string): number {
  const rest = text
    .replace(PLACEHOLDER, ' ')
    .replace(DATE_LIKE, ' ')
    .replace(ORDINAL, ' ')
    .replace(YEAR, ' ')
    .replace(/^\s*\d{1,2}[.)]\s/gm, ' ');
  return (rest.match(/\d+(?:[.,]\d+)*/g) ?? []).length;
}

/** Drops placeholders that point to nothing this conversation knows. */
export function dropUnknownPlaceholders(
  text: string,
  knownFact: (id: string) => boolean,
  knownBlock: (id: string) => boolean,
): string {
  return text.replace(
    /\[\[(f\d+|block:(b\d+))\]\]/g,
    (all, id: string, block?: string) => {
      if (block) return knownBlock(block) ? all : '';
      return knownFact(id) ? all : '';
    },
  );
}
