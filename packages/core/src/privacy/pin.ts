/** The privacy PIN: 4 to 8 digits. */
export const PIN_MIN = 4;
export const PIN_MAX = 8;

export function isValidPin(pin: string): boolean {
  return new RegExp(`^\\d{${PIN_MIN},${PIN_MAX}}$`).test(pin);
}

/** Only digits, at most PIN_MAX (what a PIN field keeps of what was typed). */
export function pinInput(value: string): string {
  return value.replace(/\D/g, '').slice(0, PIN_MAX);
}

/** The API refused because the privacy PIN must be entered first. */
export function isPrivacyLocked(error: unknown): boolean {
  return (error as { code?: string } | null)?.code === 'PRIVACY_LOCKED';
}

export const PRIVACY_STATUS_FIELDS = 'hasPin unlocked';

/** "Olvidé mi PIN": emails the signed-in user a link (always answers true). */
export const REQUEST_PRIVACY_PIN_RESET_MUTATION =
  'mutation RequestPrivacyPinReset { requestPrivacyPinReset }';

/** A new PIN with the emailed link's token (`/settings/privacy/reset?token=`). */
export const RESET_PRIVACY_PIN_MUTATION =
  'mutation ResetPrivacyPin($token: String!, $pin: String!) { resetPrivacyPin(token: $token, pin: $pin) }';

/** The API refused a PIN reset link: used, expired or someone else's. */
export function isPinResetLinkInvalid(error: unknown): boolean {
  const message = error instanceof Error ? error.message : '';
  return /no longer valid/i.test(message);
}
