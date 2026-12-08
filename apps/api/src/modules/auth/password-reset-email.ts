import { renderSimpleEmail, webAppUrl } from '../mail/mail-layout';

/** How long a password reset link works (the token's expiry). */
export const PASSWORD_RESET_MINUTES = 15;

/** The web page that sets a new password (the app opens it when installed). */
export function passwordResetLink(token: string, base = webAppUrl()): string {
  return `${base}/reset-password?token=${encodeURIComponent(token)}`;
}

/** The password reset email, in the user's language (Spanish by default). */
export function passwordResetEmail(
  locale: string | null | undefined,
  name: string | null | undefined,
  link: string,
) {
  const who = name?.trim();
  if (locale === 'en') {
    return renderSimpleEmail({
      subject: 'Reset your Finnit password',
      greeting: who ? `Hi ${who},` : 'Hi,',
      intro: [
        `Someone asked to reset the password of your Finnit account. Use this link within ${PASSWORD_RESET_MINUTES} minutes to choose a new one. If you sign in with Google or Apple, it also lets you create a password.`,
      ],
      action: { label: 'Choose a new password', url: link },
      outro: [
        'Setting a new password signs you out on every device.',
        "If you didn't ask for it, ignore this email: your password stays the same.",
      ],
    });
  }
  return renderSimpleEmail({
    subject: 'Restablece tu contraseña de Finnit',
    greeting: who ? `Hola ${who}:` : 'Hola:',
    intro: [
      `Alguien pidió restablecer la contraseña de tu cuenta de Finnit. Usa este enlace en los próximos ${PASSWORD_RESET_MINUTES} minutos para elegir una nueva. Si entras con Google o Apple, también te sirve para crear una contraseña.`,
    ],
    action: { label: 'Elegir una contraseña nueva', url: link },
    outro: [
      'Al guardar la contraseña nueva se cerrará tu sesión en todos tus dispositivos.',
      'Si no lo pediste, ignora este correo: tu contraseña no cambia.',
    ],
  });
}
