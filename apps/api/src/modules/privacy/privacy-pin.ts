/** Rules of the privacy PIN (pure, so they are easy to test). */

import { renderSimpleEmail } from '../mail/mail-layout';

export const PRIVACY_PIN_MIN = 4;
export const PRIVACY_PIN_MAX = 8;
/** Wrong PINs in a row before a pause. */
export const MAX_PIN_ATTEMPTS = 5;
export const PIN_LOCK_MINUTES = 15;
/** How long an unlock lasts. */
export const UNLOCK_MINUTES = 10;
/** How long a reset link works. */
export const RESET_LINK_MINUTES = 30;
/** Request header with the unlock token (the web adds it from its cookie). */
export const PRIVACY_UNLOCK_HEADER = 'x-privacy-unlock';

export function isValidPin(pin: string): boolean {
  return new RegExp(`^\\d{${PRIVACY_PIN_MIN},${PRIVACY_PIN_MAX}}$`).test(pin);
}

/** After a wrong PIN: the new count, and until when attempts pause (if they do). */
export function afterWrongPin(
  failedAttempts: number,
  now: Date,
): { failedAttempts: number; lockedUntil: Date | null } {
  const next = failedAttempts + 1;
  if (next < MAX_PIN_ATTEMPTS)
    return { failedAttempts: next, lockedUntil: null };
  return {
    failedAttempts: 0,
    lockedUntil: new Date(now.getTime() + PIN_LOCK_MINUTES * 60_000),
  };
}

/** The reset email, in the user's language (Spanish by default). */
export function resetEmail(
  locale: string,
  name: string,
  link: string,
): { subject: string; text: string; html: string } {
  if (locale === 'en') {
    return renderSimpleEmail({
      subject: 'Reset your Finnit privacy PIN',
      greeting: `Hi ${name},`,
      intro: [
        `Use this link within ${RESET_LINK_MINUTES} minutes to choose a new privacy PIN.`,
      ],
      action: { label: 'Choose a new PIN', url: link },
      outro: [
        "If you didn't ask for it, ignore this email; your PIN stays the same.",
      ],
    });
  }
  return renderSimpleEmail({
    subject: 'Restablece tu PIN de privacidad de Finnit',
    greeting: `Hola ${name}:`,
    intro: [
      `Usa este enlace en los próximos ${RESET_LINK_MINUTES} minutos para elegir un PIN de privacidad nuevo.`,
    ],
    action: { label: 'Elegir un PIN nuevo', url: link },
    outro: ['Si no lo pediste, ignora este correo; tu PIN no cambia.'],
  });
}
