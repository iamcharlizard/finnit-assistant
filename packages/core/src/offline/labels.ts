/**
 * What a pending change says in the sync sheet ("Nuevo gasto · Starbucks"):
 * a message key under `offline.ops` and its values, translated when it is
 * shown, so the list follows the app's language. `later`: the server
 * completes it when it syncs (a loan's schedule, a transfer converted).
 */
export interface OpLabel {
  key: string;
  values?: Record<string, string | number>;
  later?: boolean;
}

export function opLabel(key: string, values?: Record<string, string | number>, later = false): OpLabel {
  return { key, ...(values && { values }), ...(later && { later: true }) };
}

/** A stored label: older copies kept plain text. */
export type StoredLabel = OpLabel | string;
