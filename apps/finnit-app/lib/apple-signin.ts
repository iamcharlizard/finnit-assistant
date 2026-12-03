import { requireOptionalNativeModule } from 'expo';
import * as Crypto from 'expo-crypto';

type AppleAuthModule = typeof import('expo-apple-authentication');

/** Outcome of asking Apple for an identity token on the device. */
export type AppleIdentityResult =
  | { type: 'success'; identityToken: string; nonce: string }
  | { type: 'cancelled' }
  | { type: 'unavailable' }
  | { type: 'error' };

let cachedModule: AppleAuthModule | null | undefined;

/**
 * Loads expo-apple-authentication lazily: iOS only, and only in builds that
 * include its native code (a build made before it was added has none).
 */
export function loadAppleModule(): AppleAuthModule | null {
  if (cachedModule !== undefined) return cachedModule;
  cachedModule = null;
  if (process.env.EXPO_OS !== 'ios') return cachedModule;
  try {
    if (requireOptionalNativeModule('ExpoAppleAuthentication')) {
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      cachedModule = require('expo-apple-authentication') as AppleAuthModule;
    }
  } catch {
    cachedModule = null;
  }
  return cachedModule;
}

/** Whether "Continuar con Apple" can be shown on this device. */
export async function isAppleSignInAvailable(): Promise<boolean> {
  const mod = loadAppleModule();
  if (!mod) return false;
  try {
    return await mod.isAvailableAsync();
  } catch {
    return false;
  }
}

/**
 * Shows Apple's sheet and returns its identity token (audience: the app's
 * bundle id, what the API verifies) and the nonce sent with the request,
 * which the API checks against the token.
 */
export async function requestAppleIdentity(): Promise<AppleIdentityResult> {
  const mod = loadAppleModule();
  if (!mod) return { type: 'unavailable' };
  const nonce = Crypto.randomUUID();
  try {
    const credential = await mod.signInAsync({
      requestedScopes: [mod.AppleAuthenticationScope.EMAIL],
      nonce,
    });
    if (!credential.identityToken) return { type: 'error' };
    return { type: 'success', identityToken: credential.identityToken, nonce };
  } catch (error) {
    if ((error as { code?: string }).code === 'ERR_REQUEST_CANCELED') {
      return { type: 'cancelled' };
    }
    if (__DEV__) console.warn('[apple] sign-in failed', error);
    return { type: 'error' };
  }
}
