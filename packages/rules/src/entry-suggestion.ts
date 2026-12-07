/**
 * What the expense/income form fills in once a name is typed: the category
 * and account the user gave that merchant before, and the scheduled payment
 * it looks like. Pure rules shared by the API (`suggestEntryFields`) and the
 * device's offline resolver, so both answer the same.
 */
import { aliasOrder, normalizeAliasText, pickAlias, type AliasCandidate } from './alias-match';
import { ruleKey } from './merchant';
import { normalizeText } from './parse-utils';
import {
  doubtfulOccurrenceMatches,
  identifiesRecurring,
  OCCURRENCE_DATE_WINDOW_DAYS,
  type CandidateOccurrence,
} from './statement-matching';

/** Past categorizations looked at for the category (same as the edit form's). */
export const ENTRY_CATEGORY_DAYS = 365;
/** Past movements looked at for the account. */
export const ENTRY_ACCOUNT_DAYS = 180;
/** Scheduled payments due this many days around the movement's date. */
export const ENTRY_PAYMENT_WINDOW_DAYS = OCCURRENCE_DATE_WINDOW_DAYS;
/** A clear favourite needs this share of the movements… */
const MIN_SHARE = 0.6;
/** …and this many of them, when the merchant has had others. */
const MIN_COUNT = 2;
/** A typed key this long also matches merchants that start with it ("NETFLIX" → "NETFLIXCOM"). */
const MIN_PREFIX = 4;

const DAY_MS = 86_400_000;

/**
 * The movements of the merchant the user typed: those whose key (the
 * merchant rule's, `ruleKey`) is the typed one, else, for a key of 4+
 * characters, those whose key starts with it. Empty for a name too short.
 */
export function sameMerchant<T>(samples: T[], name: string, textOf: (sample: NoInfer<T>) => string | null): T[] {
  const key = ruleKey(name);
  if (!key) return [];
  const keyed = samples.map((sample) => ({ sample, key: ruleKey(textOf(sample)) }));
  const exact = keyed.filter((k) => k.key === key);
  if (exact.length > 0 || key.length < MIN_PREFIX) return exact.map((k) => k.sample);
  return keyed.filter((k) => k.key?.startsWith(key)).map((k) => k.sample);
}

/**
 * The category those movements had: the only one, or the clear favourite
 * (2+ movements and 60 %). Null without one (a tie, a mix).
 */
export function favouriteCategory(categoryIds: string[]): string | null {
  const counts = new Map<string, number>();
  for (const id of categoryIds) counts.set(id, (counts.get(id) ?? 0) + 1);
  const ranked = [...counts.entries()].sort((a, b) => b[1] - a[1]);
  if (ranked.length === 0) return null;
  const [best, bestCount] = ranked[0]!;
  if (ranked.length === 1) return best;
  if (ranked[1]![1] === bestCount) return null;
  return bestCount >= MIN_COUNT && bestCount / categoryIds.length >= MIN_SHARE ? best : null;
}

/**
 * The account used most with that merchant (ties: the one used last),
 * among `open` accounts. Null without movements in an open account.
 */
export function mostUsedAccount(
  samples: { accountId: string; date: string }[],
  open: ReadonlySet<string>,
): string | null {
  const byAccount = new Map<string, { count: number; last: string }>();
  for (const { accountId, date } of samples) {
    if (!open.has(accountId)) continue;
    const row = byAccount.get(accountId) ?? { count: 0, last: '' };
    row.count += 1;
    if (date > row.last) row.last = date;
    byAccount.set(accountId, row);
  }
  let best: { id: string; count: number; last: string } | null = null;
  for (const [id, row] of byAccount) {
    if (!best || row.count > best.count || (row.count === best.count && row.last > best.last)) {
      best = { id, ...row };
    }
  }
  return best?.id ?? null;
}

/**
 * The category of the automatic name for a typed name: the alias whose
 * pattern matches it (as on a movement's text), else one whose shown name
 * is the typed one. Null when that alias has no category. Regular
 * expressions are left to the server (Postgres's, not JavaScript's).
 */
export function aliasCategoryFor<T extends AliasCandidate & { categoryId: string | null; displayName: string }>(
  aliases: T[],
  name: string,
): string | null {
  const plain = aliases.filter((a) => a.matchType !== 'regex' && a.pattern.trim().length > 0);
  const byPattern = pickAlias(plain, name);
  if (byPattern) return byPattern.categoryId;
  const wanted = normalizeAliasText(name);
  return (
    [...aliases].sort(aliasOrder).find((a) => a.active && a.categoryId && normalizeAliasText(a.displayName) === wanted)
      ?.categoryId ?? null
  );
}

/**
 * The pending scheduled payment an expense being typed looks like: its
 * name (or the payment's pattern) appears in the typed name and it is due
 * within 10 days of the date. With an amount, the same rule as the
 * "¿Es el pago de…?" ask after saving (`doubtfulOccurrenceMatches`,
 * clear matches included); without one, the closest due date. Returns the
 * occurrence id, or null.
 */
export function entryPaymentMatch(
  entry: { date: Date; amount: number | null; text: string },
  occurrences: CandidateOccurrence[],
): string | null {
  if (normalizeText(entry.text).length < 3) return null;
  // The typed name is the payment's name more often than its bank pattern.
  const byName = occurrences.flatMap((o) => (o.merchantPattern ? [o, { ...o, merchantPattern: null }] : [o]));
  if (entry.amount !== null && entry.amount > 0) {
    const [match] = doubtfulOccurrenceMatches(
      [{ id: 'entry', date: entry.date, amount: entry.amount, text: entry.text }],
      byName,
      { includeClear: true },
    );
    return match?.occurrenceId ?? null;
  }
  const text = normalizeText(entry.text);
  let best: { id: string; days: number } | null = null;
  for (const o of byName) {
    const days = Math.abs(o.dueDate.getTime() - entry.date.getTime()) / DAY_MS;
    if (days > ENTRY_PAYMENT_WINDOW_DAYS || !identifiesRecurring(text, o)) continue;
    if (!best || days < best.days) best = { id: o.id, days };
  }
  return best?.id ?? null;
}
