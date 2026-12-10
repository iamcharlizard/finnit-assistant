import * as SecureStore from 'expo-secure-store';

/**
 * What the app keeps in the device's secure storage (Keychain / Keystore).
 * Tokens never go anywhere else.
 */
const KEYS = {
  accessToken: 'accessToken',
  refreshToken: 'refreshToken',
  provider: 'authProvider',
  privacyToken: 'privacyUnlockToken',
  privacyExpiresAt: 'privacyUnlockExpiresAt',
  locale: 'locale',
  appearance: 'appearance',
  themePreview: 'themePreview',
  /** 'false': sign out when the app starts again ("Mantener sesión iniciada" off). */
  remember: 'rememberSession',
  /** '1': amounts hidden on this device ("Ocultar montos"). */
  hideAmounts: 'hideAmounts',
  /** 'off': don't suggest creating a privacy PIN again. */
  pinSuggestion: 'pinSuggestion',
  /** Home sections folded on this device, comma separated ("accounts,debts"). */
  collapsedSections: 'collapsedSections',
  /** 'calendar': Inicio's "Próximos pagos" shows the month's calendar instead of the list. */
  upcomingView: 'upcomingView',
  /** The onboarding version seen on this device ("v1"): it isn't shown again. */
  onboarding: 'onboarding',
  /** '1': transfers don't list their two sides ("Modo compacto en transferencias"). */
  compactTransfers: 'compactTransfers',
  /** 'bottom': toasts appear at the bottom, over the tab bar (else at the top). */
  toastPosition: 'toastPosition',
  /** '0': accounts hide "Manual" / when they synced ("Mostrar modo de sincronización"). */
  showSyncMode: 'showSyncMode',
  /** The key of the offline copy's encrypted database (SQLCipher), per device. */
  offlineDbKey: 'offlineDbKey',
  /** This device's id for the offline sync (the server records it with each push). */
  deviceId: 'deviceId',
  /** The last signed-in user (the offline copy opens with it, even without a connection). */
  lastUser: 'lastUser',
  /** That user's profile, so the app opens without a connection. */
  cachedMe: 'cachedMe',
  /** The last local-data reset run (`EXPO_PUBLIC_RESET_LOCAL_DATA` of the build that asked for it). */
  resetLocalData: 'resetLocalData',
  /** The Expo push token this device registered for the signed-in user (unregistered on sign-out). */
  pushToken: 'pushToken',
  /** '1': the app already asked for notifications once on its own (Configuración can still ask). */
  pushPrompted: 'pushPrompted',
  /** The feature flags last loaded, `{ userId, keys }` (the app starts with them offline). */
  features: 'features',
  /** Whether a bank can be connected, last answered: `{ userId, available }` (no flicker offline). */
  bankSync: 'bankSync',
  /** "Configura tu cuenta": `{ userId, progress, queue }`, the last progress and the marks made offline. */
  onboardingProgress: 'onboardingProgress',
} as const;

type Key = keyof typeof KEYS;

/**
 * What the background sync reads while the phone is locked (iOS wakes the
 * app mostly then): readable after the first unlock since it was turned
 * on. The database key and the device id never leave this phone (a
 * restored backup can't open an old copy). Everything else keeps the
 * default: only while unlocked.
 */
const BACKGROUND: Partial<Record<Key, SecureStore.SecureStoreOptions>> = {
  accessToken: { keychainAccessible: SecureStore.AFTER_FIRST_UNLOCK },
  refreshToken: { keychainAccessible: SecureStore.AFTER_FIRST_UNLOCK },
  provider: { keychainAccessible: SecureStore.AFTER_FIRST_UNLOCK },
  remember: { keychainAccessible: SecureStore.AFTER_FIRST_UNLOCK },
  lastUser: { keychainAccessible: SecureStore.AFTER_FIRST_UNLOCK },
  resetLocalData: { keychainAccessible: SecureStore.AFTER_FIRST_UNLOCK },
  offlineDbKey: { keychainAccessible: SecureStore.AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY },
  deviceId: { keychainAccessible: SecureStore.AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY },
};

/** Items saved before they had their accessibility: saved again once, with it. */
const migrated = new Set<Key>();

export function readItem(key: Key): string | null {
  try {
    return readItemOrThrow(key);
  } catch {
    return null;
  }
}

/**
 * Like `readItem`, but a storage that can't be read throws instead of
 * looking empty: for what must never be replaced just because reading
 * failed once (the offline copy's key).
 */
export function readItemOrThrow(key: Key): string | null {
  const value = SecureStore.getItem(KEYS[key], BACKGROUND[key]);
  const options = BACKGROUND[key];
  if (value !== null && options && !migrated.has(key)) {
    migrated.add(key);
    void SecureStore.setItemAsync(KEYS[key], value, options).catch(() => migrated.delete(key));
  }
  return value;
}

export async function writeItem(key: Key, value: string | null): Promise<void> {
  try {
    if (value === null) await SecureStore.deleteItemAsync(KEYS[key], BACKGROUND[key]);
    else await SecureStore.setItemAsync(KEYS[key], value, BACKGROUND[key]);
  } catch {
    // Storage unavailable (e.g. locked device): the app works without it.
  }
}

/** Like `writeItem`, but a failed write throws (the offline copy's key must be saved before use). */
export async function writeItemOrThrow(key: Key, value: string): Promise<void> {
  await SecureStore.setItemAsync(KEYS[key], value, BACKGROUND[key]);
}

export type AuthProviderKind = 'password' | 'google' | 'apple';

export async function saveTokens(
  tokens: { accessToken: string; refreshToken: string },
  provider?: AuthProviderKind,
): Promise<void> {
  await Promise.all([
    writeItem('accessToken', tokens.accessToken),
    writeItem('refreshToken', tokens.refreshToken),
    provider ? writeItem('provider', provider) : Promise.resolve(),
  ]);
}

export async function clearSession(): Promise<void> {
  await Promise.all(
    (['accessToken', 'refreshToken', 'provider', 'privacyToken', 'privacyExpiresAt', 'remember'] as Key[]).map(
      (key) => writeItem(key, null),
    ),
  );
}

/**
 * The privacy unlock (after entering the privacy PIN): the API's
 * short-lived token, sent as `x-privacy-unlock` until it expires.
 */
export function privacyUnlockToken(now = Date.now()): string | null {
  const token = readItem('privacyToken');
  const expiresAt = Date.parse(readItem('privacyExpiresAt') ?? '');
  return token && Number.isFinite(expiresAt) && expiresAt > now ? token : null;
}

export async function savePrivacyUnlock(token: string | null, expiresAt?: string) {
  await Promise.all([
    writeItem('privacyToken', token),
    writeItem('privacyExpiresAt', token ? (expiresAt ?? null) : null),
  ]);
}
