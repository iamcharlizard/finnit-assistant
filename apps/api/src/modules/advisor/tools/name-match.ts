/**
 * Matching the names the user says ("transferencias sin seguimiento",
 * "la Explora") against their categories and accounts: case, accents and
 * punctuation don't matter. Pure, so the filters can be tested alone.
 */

/** Lower case, no accents, only letters and digits separated by one space. */
export function normalizeName(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9ñ]+/g, ' ')
    .trim();
}

export interface NamedItem {
  id: string;
  /** Every name the item answers to (localized, original, a parent's path). */
  names: string[];
}

export interface NameMatch {
  query: string;
  /** Ids that answered, best tier only (several when the name is shared). */
  ids: string[];
  how: 'exact' | 'partial' | 'words' | 'none';
}

/** Words of a normalized name, without very short filler words. */
const words = (normalized: string) =>
  normalized.split(' ').filter((w) => w.length > 2);

/**
 * The items a name points to, by the first tier that finds any: the same
 * name; a name that contains the query or is contained in it (3+
 * characters); every word of the query in the name.
 */
export function matchName(query: string, items: NamedItem[]): NameMatch {
  const q = normalizeName(query);
  if (!q) return { query, ids: [], how: 'none' };
  const normalized = items.map((item) => ({
    id: item.id,
    names: item.names.map(normalizeName).filter(Boolean),
  }));
  const pick = (test: (name: string) => boolean) =>
    normalized.filter((i) => i.names.some(test)).map((i) => i.id);

  const exact = pick((n) => n === q);
  if (exact.length) return { query, ids: exact, how: 'exact' };
  if (q.length >= 3) {
    const partial = pick(
      (n) => n.includes(q) || (n.length >= 3 && q.includes(n)),
    );
    if (partial.length) return { query, ids: partial, how: 'partial' };
  }
  const qWords = words(q);
  if (qWords.length) {
    const byWords = pick((n) => {
      const nWords = words(n);
      return qWords.every((w) => nWords.some((x) => x.startsWith(w)));
    });
    if (byWords.length) return { query, ids: byWords, how: 'words' };
  }
  return { query, ids: [], how: 'none' };
}

/** Up to `limit` items sharing the most words with a name nothing matched. */
export function closestNames(
  query: string,
  items: NamedItem[],
  limit = 5,
): string[] {
  const qWords = words(normalizeName(query));
  return items
    .map((item) => {
      const name = item.names[0] ?? '';
      const nWords = words(normalizeName(item.names.join(' ')));
      const score = qWords.filter((w) =>
        nWords.some((x) => x.startsWith(w) || w.startsWith(x)),
      ).length;
      return { name, score };
    })
    .filter((x) => x.score > 0)
    .sort((a, b) => b.score - a.score || a.name.localeCompare(b.name))
    .slice(0, limit)
    .map((x) => x.name);
}
