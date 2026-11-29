/**
 * Display preferences kept per device (web: cookies the server reads, so
 * the first render already follows them; mobile: secure storage), set in
 * Settings → Movimientos.
 */

/** "Modo compacto en transferencias": transfers don't list their two sides. */
export const COMPACT_TRANSFERS_COOKIE = 'finnit-compact-transfers';
/** "Mostrar modo de sincronización": accounts show "Manual" / when they synced. */
export const SHOW_SYNC_MODE_COOKIE = 'finnit-show-sync';

export interface DisplayPreferences {
  compactTransfers: boolean;
  showSyncMode: boolean;
}

/** Off unless the user turned it on. */
export function parseCompactTransfers(
  value: string | null | undefined,
): boolean {
  return value === '1';
}

/** On unless the user turned it off (accounts always showed it). */
export function parseShowSyncMode(value: string | null | undefined): boolean {
  return value !== '0';
}

/** The stored value of a display switch ('1' / '0'). */
export function serializeSwitch(on: boolean): '1' | '0' {
  return on ? '1' : '0';
}
