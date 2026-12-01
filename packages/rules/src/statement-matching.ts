import { ImportedLineKind, TransactionType } from './enums';
import { DEBIT_KINDS } from './statement-lines';
import { normalizeText } from './parse-utils';

const DAY_MS = 86_400_000;
/** A registered transaction may be dated this many days from the statement line. */
export const TRANSACTION_DATE_WINDOW_DAYS = 3;
/** A recurring charge may land this many days from its due date. */
export const OCCURRENCE_DATE_WINDOW_DAYS = 10;
/** Fixed-price subscriptions still match after a price change of up to 15%. */
const FIXED_AMOUNT_TOLERANCE = 0.15;
/** Variable bills (power, water) match within ±50% of the estimate. */
const VARIABLE_AMOUNT_TOLERANCE = 0.5;

export interface LineToMatch {
  id: string;
  date: Date;
  amount: number;
  kind: ImportedLineKind;
  description: string | null;
  merchant: string | null;
  /** A card installment's "N de M": its M. */
  installmentTotal?: number | null;
}

export interface CandidateTransaction {
  id: string;
  type: TransactionType;
  amount: number;
  txnDate: Date;
  merchantName: string | null;
  description: string | null;
  /** "En proceso" (e.g. from a screenshot): its amount may still change. */
  inProcess?: boolean;
  /** Signed effect on the balance: tells a transfer's sides apart. */
  balanceEffect?: number | null;
}

/** An "en proceso" movement may post up to this many days later… */
export const IN_PROCESS_DAYS_AFTER = 7;
/** …and for a different amount: up to 15 % or $50, whichever is more. */
const IN_PROCESS_AMOUNT_SHARE = 0.15;
const IN_PROCESS_AMOUNT_MIN = 50;

/** The posted line can settle this "en proceso" movement despite another amount. */
function settlesInProcess(
  line: LineToMatch,
  candidate: CandidateTransaction,
  sharedWords: number,
): boolean {
  if (!candidate.inProcess || sharedWords === 0) return false;
  const diff = Math.abs(candidate.amount - line.amount);
  if (
    diff >
    Math.max(IN_PROCESS_AMOUNT_MIN, candidate.amount * IN_PROCESS_AMOUNT_SHARE)
  ) {
    return false;
  }
  const days = (line.date.getTime() - candidate.txnDate.getTime()) / DAY_MS;
  return days >= -1 && days <= IN_PROCESS_DAYS_AFTER;
}

export interface CandidateOccurrence {
  id: string;
  dueDate: Date;
  expectedAmount: number;
  expenseName: string;
  merchantPattern: string | null;
  isVariableAmount: boolean;
  /** A card purchase in installments: how many installments it has. */
  installmentsTotal?: number | null;
  /** Charged in another currency: the amount in the account's is only an estimate. */
  originalCurrency?: string | null;
}

const daysBetween = (a: Date, b: Date) =>
  Math.abs(a.getTime() - b.getTime()) / DAY_MS;

function lineText(line: LineToMatch): string {
  return normalizeText(`${line.merchant ?? ''} ${line.description ?? ''}`);
}

/** Shared words of 3+ letters: a tie-breaker between same-amount candidates. */
function similarity(a: string, b: string): number {
  const words = new Set(a.split(' ').filter((w) => w.length >= 3));
  return b.split(' ').filter((w) => w.length >= 3 && words.has(w)).length;
}

function typeMatches(
  kind: ImportedLineKind,
  candidate: Pick<CandidateTransaction, 'type' | 'balanceEffect'>,
): boolean {
  const { type, balanceEffect } = candidate;
  const effect = balanceEffect ?? null;
  // A charge is an expense or the side a transfer leaves from.
  if (DEBIT_KINDS.has(kind)) {
    return (
      type === TransactionType.expense ||
      (type === TransactionType.transfer && effect !== null && effect < 0)
    );
  }
  // Payments and refunds increase the card balance.
  return (
    type === TransactionType.income ||
    type === TransactionType.adjustment ||
    (type === TransactionType.transfer && (effect === null || effect > 0))
  );
}

/**
 * Links statement lines to transactions already registered in the app: same
 * amount, compatible direction and a close date. An "en proceso" movement
 * also matches its posted line with another amount or a later date when
 * they share a word (exact matches win). Each transaction is used once.
 * Returns lineId → transactionId.
 */
export function matchTransactions(
  lines: LineToMatch[],
  candidates: CandidateTransaction[],
): Map<string, string> {
  const result = new Map<string, string>();
  const available = new Set(candidates.map((c) => c.id));

  for (const line of lines) {
    const text = lineText(line);
    let best:
      | { id: string; exact: boolean; days: number; score: number }
      | undefined;

    for (const candidate of candidates) {
      if (!available.has(candidate.id)) continue;
      if (!typeMatches(line.kind, candidate)) continue;
      const days = daysBetween(candidate.txnDate, line.date);
      const score = similarity(
        text,
        normalizeText(
          `${candidate.merchantName ?? ''} ${candidate.description ?? ''}`,
        ),
      );
      const exact =
        Math.abs(candidate.amount - line.amount) <= 0.01 &&
        days <= TRANSACTION_DATE_WINDOW_DAYS;
      if (!exact && !settlesInProcess(line, candidate, score)) continue;

      if (
        !best ||
        (exact && !best.exact) ||
        (exact === best.exact &&
          (days < best.days || (days === best.days && score > best.score)))
      ) {
        best = { id: candidate.id, exact, days, score };
      }
    }

    if (best) {
      result.set(line.id, best.id);
      available.delete(best.id);
    }
  }
  return result;
}

/**
 * Whether a movement's text (already `normalizeText`-ed) belongs to a
 * recurring expense: its merchant pattern appears in it, or, without a
 * pattern, the expense name does. Also used by recurring suggestions to skip
 * merchants the user already tracks.
 */
export function identifiesRecurring(
  normalizedText: string,
  expense: { merchantPattern: string | null; expenseName: string },
): boolean {
  if (expense.merchantPattern) {
    return normalizedText.includes(normalizeText(expense.merchantPattern));
  }
  // Without a pattern, the expense name must appear in the line.
  const name = normalizeText(expense.expenseName);
  return name.length >= 3 && normalizedText.includes(name);
}

function identifies(
  line: LineToMatch,
  occurrence: CandidateOccurrence,
): boolean {
  // The bank names an installment "N de M" with the store's name changed:
  // the same M on the same card (and the amount) is enough.
  if (
    line.installmentTotal &&
    occurrence.installmentsTotal &&
    line.installmentTotal === occurrence.installmentsTotal
  ) {
    return true;
  }
  return identifiesRecurring(lineText(line), occurrence);
}

/**
 * Whether an amount pays a recurring payment of `expected`: within 15%
 * (a price change), or 50% for variable bills; never less than $1 apart.
 */
export function fitsRecurringAmount(
  amount: number,
  expected: number,
  isVariableAmount: boolean,
): boolean {
  const tolerance = isVariableAmount
    ? VARIABLE_AMOUNT_TOLERANCE
    : FIXED_AMOUNT_TOLERANCE;
  return Math.abs(amount - expected) <= Math.max(1, expected * tolerance);
}

function amountFits(
  line: LineToMatch,
  occurrence: CandidateOccurrence,
): boolean {
  return fitsRecurringAmount(
    line.amount,
    occurrence.expectedAmount,
    occurrence.isVariableAmount,
  );
}

/**
 * Links debit lines to the recurring payments they settle (e.g. the monthly
 * Netflix charge). Each occurrence is used once; the closest due date wins.
 * Returns lineId → occurrenceId.
 */
export function matchOccurrences(
  lines: LineToMatch[],
  occurrences: CandidateOccurrence[],
): Map<string, string> {
  const result = new Map<string, string>();
  const available = new Set(occurrences.map((o) => o.id));

  for (const line of lines) {
    if (!DEBIT_KINDS.has(line.kind)) continue;
    let best: { id: string; days: number } | undefined;

    for (const occurrence of occurrences) {
      if (!available.has(occurrence.id)) continue;
      const days = daysBetween(occurrence.dueDate, line.date);
      if (days > OCCURRENCE_DATE_WINDOW_DAYS) continue;
      if (!identifies(line, occurrence) || !amountFits(line, occurrence)) {
        continue;
      }
      if (!best || days < best.days) best = { id: occurrence.id, days };
    }

    if (best) {
      result.set(line.id, best.id);
      available.delete(best.id);
    }
  }
  return result;
}

/** How far off a doubtful match's amount may be: 40%, 60% in another currency, 100% for variable bills. */
const DOUBTFUL_TOLERANCE = 0.4;
const DOUBTFUL_CURRENCY_TOLERANCE = 0.6;
const DOUBTFUL_VARIABLE_TOLERANCE = 1;

export interface MovementToSuggest {
  id: string;
  date: Date;
  amount: number;
  /** Its merchant and description. */
  text: string;
}

/** `fits`: a clear match, only asked about for a movement made by hand. */
export type DoubtfulReason = 'amount' | 'currency' | 'fits';

export interface DoubtfulMatch {
  transactionId: string;
  occurrenceId: string;
  reason: DoubtfulReason;
}

/**
 * Movements that name a recurring payment and fall near its date but whose
 * amount is off for a clear match (a price change, or charged in another
 * currency): the user confirms or dismisses them. One payment per movement
 * (the closest date), each payment once. Clear matches
 * (`matchOccurrences`) are linked without asking and never come here, unless
 * `includeClear` (an expense made by hand: "¿Es el pago de…?").
 */
export function doubtfulOccurrenceMatches(
  movements: MovementToSuggest[],
  occurrences: CandidateOccurrence[],
  { includeClear = false }: { includeClear?: boolean } = {},
): DoubtfulMatch[] {
  const result: DoubtfulMatch[] = [];
  const available = new Set(occurrences.map((o) => o.id));
  for (const movement of movements) {
    const text = normalizeText(movement.text);
    let best: { occurrence: CandidateOccurrence; days: number } | undefined;
    for (const occurrence of occurrences) {
      if (!available.has(occurrence.id)) continue;
      const days = daysBetween(occurrence.dueDate, movement.date);
      if (days > OCCURRENCE_DATE_WINDOW_DAYS) continue;
      if (!identifiesRecurring(text, occurrence)) continue;
      const foreign = Boolean(occurrence.originalCurrency);
      const fits = fitsRecurringAmount(
        movement.amount,
        occurrence.expectedAmount,
        occurrence.isVariableAmount,
      );
      // A clear match in the account's own currency needs no question.
      if (fits && !foreign && !includeClear) continue;
      const tolerance = occurrence.isVariableAmount
        ? DOUBTFUL_VARIABLE_TOLERANCE
        : foreign
          ? DOUBTFUL_CURRENCY_TOLERANCE
          : DOUBTFUL_TOLERANCE;
      if (
        Math.abs(movement.amount - occurrence.expectedAmount) >
        Math.max(1, occurrence.expectedAmount * tolerance)
      ) {
        continue;
      }
      if (!best || days < best.days) best = { occurrence, days };
    }
    if (best) {
      const { occurrence } = best;
      available.delete(occurrence.id);
      result.push({
        transactionId: movement.id,
        occurrenceId: occurrence.id,
        reason: occurrence.originalCurrency
          ? 'currency'
          : fitsRecurringAmount(
                movement.amount,
                occurrence.expectedAmount,
                occurrence.isVariableAmount,
              )
            ? 'fits'
            : 'amount',
      });
    }
  }
  return result;
}
