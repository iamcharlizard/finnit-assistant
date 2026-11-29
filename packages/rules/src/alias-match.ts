/**
 * Automatic names (merchant aliases) matched like the API's SQL
 * (merchant-alias.sql.ts): plain modes compare the texts lowercased,
 * without accents, trimmed and with single spaces; regex is
 * case-insensitive over the texts without accents. The device uses it for
 * its offline copy; the API keeps matching in Postgres.
 */

export type AliasMatchType = 'contains' | 'starts_with' | 'exact' | 'regex';

const unaccent = (value: string) => value.normalize('NFD').replace(/[̀-ͯ]/g, '');

/** Lowercase, no accents, single spaces, trimmed. */
export const normalizeAliasText = (value: string) => unaccent(value.toLowerCase()).trim().replace(/\s+/g, ' ');

/** The movement's original text: merchantName, else description. */
export function originalText(row: { merchantName?: string | null; description?: string | null }): string {
  return row.merchantName?.trim() || row.description || '';
}

/** Whether a regular expression compiles (the API checks it in Postgres). */
export function isValidAliasRegex(pattern: string): boolean {
  try {
    new RegExp(unaccent(pattern), 'i');
    return true;
  } catch {
    return false;
  }
}

export function aliasMatches(matchType: string, text: string, pattern: string): boolean {
  switch (matchType) {
    case 'contains':
      return normalizeAliasText(text).includes(normalizeAliasText(pattern));
    case 'starts_with':
      return normalizeAliasText(text).startsWith(normalizeAliasText(pattern));
    case 'exact':
      return normalizeAliasText(text) === normalizeAliasText(pattern);
    case 'regex':
      try {
        return new RegExp(unaccent(pattern), 'i').test(unaccent(text));
      } catch {
        return false;
      }
    default:
      return false;
  }
}

export interface AliasCandidate {
  id: string;
  matchType: string;
  pattern: string;
  active: boolean;
  isProtected: boolean;
  priority: number;
  createdAt: string;
}

/** Protected rules first, then priority, then the newest (the API's ORDER BY). */
export function aliasOrder(a: AliasCandidate, b: AliasCandidate): number {
  return (
    Number(b.isProtected) - Number(a.isProtected) ||
    b.priority - a.priority ||
    b.createdAt.localeCompare(a.createdAt) ||
    b.id.localeCompare(a.id)
  );
}

/** The alias that names a text: the first active one, in `aliasOrder`, whose pattern matches. */
export function pickAlias<T extends AliasCandidate>(aliases: T[], text: string): T | null {
  return [...aliases].sort(aliasOrder).find((a) => a.active && aliasMatches(a.matchType, text, a.pattern)) ?? null;
}
