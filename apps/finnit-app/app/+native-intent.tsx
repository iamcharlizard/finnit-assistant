/**
 * Links that open the app (universal links / App Links on the web's host,
 * and the app's own scheme) before Expo Router maps them to a route:
 * - /reset-password?token= maps as is (app/reset-password.tsx, public).
 * - /settings/privacy/reset?token= (the "Olvidé mi PIN" email; on the web a
 *   settings page) opens the app's PIN reset sheet, (app)/privacy-reset.
 * Anything else passes through unchanged.
 */
const PIN_RESET = /^(?:[a-z][\w+.-]*:\/\/[^/?#]*)?\/?settings\/privacy\/reset\/?(\?[^#]*)?(?:#.*)?$/i;

export function redirectSystemPath({ path }: { path: string; initial: boolean }): string {
  // https://finnit.app/settings/…, finnitapp://settings/… (host = "settings") or /settings/….
  const normalized = path.replace(/^([a-z][\w+.-]*:\/\/)settings\//i, '$1/settings/');
  const match = PIN_RESET.exec(normalized) ?? PIN_RESET.exec(path.replace(/^[a-z][\w+.-]*:\/\//i, '/'));
  if (!match) return path;
  const token = /(?:^\?|&)token=([^&]*)/.exec(match[1] ?? '')?.[1];
  return token ? `/privacy-reset?token=${token}` : '/privacy-reset';
}
