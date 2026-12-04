import { shortDate, todayKey } from '../finance/dates';
import type { Localizer } from '../i18n/translator';

/**
 * What the mobile app is running, read by the app from expo-application and
 * expo-updates (this module stays free of them): the store version and build
 * number of the binary, and which JavaScript bundle it runs.
 */
export interface RunningApp {
  /** The binary's marketing version (CFBundleShortVersionString), e.g. "1.1.0". */
  version: string | null;
  /** The binary's build number (CFBundleVersion), e.g. "12". */
  build: string | null;
  variant: 'production' | 'beta' | 'development';
  /** A development bundle served by Metro (`__DEV__`). */
  development: boolean;
  /** expo-updates is on (only the production variant's store builds). */
  updatesEnabled: boolean;
  /** Running the bundle inside the binary, not a downloaded update. */
  embedded: boolean;
  updateId: string | null;
  /** When the running update was published. */
  updateCreatedAt: Date | null;
  /** The build's update channel (`production`, `testflight`). */
  channel: string | null;
}

export interface AppInfoView {
  /** "Finnit 1.1.0 (12)" */
  version: string;
  /** "Actualización 3f2a1c · 5 dic", "Actualización incluida en la app", "Finnit Dev · desarrollo". */
  update: string;
}

/** The first characters of an update id, enough to tell updates apart: "3f2a1c". */
export function shortUpdateId(id: string, length = 6): string {
  return id.replace(/-/g, '').slice(0, length).toLowerCase();
}

/** Each variant's app name, as the home screen shows it. */
const APP_NAMES: Record<RunningApp['variant'], string> = {
  production: 'Finnit',
  beta: 'Finnit Beta',
  development: 'Finnit Dev',
};

/** "1.1.0 (12)", "1.1.0" without a build number, "—" without either. */
function versionText(app: RunningApp): string {
  if (!app.version) return app.build ? `(${app.build})` : '—';
  return app.build ? `${app.version} (${app.build})` : app.version;
}

/** The Settings footer: the binary's version and the bundle it runs. */
export function appInfoView(
  app: RunningApp,
  { t, locale }: Localizer,
): AppInfoView {
  const version = t('settings.about.version', { version: versionText(app) });
  const name = APP_NAMES[app.variant];
  if (app.development || app.variant === 'development')
    return { version, update: t('settings.about.development', { name }) };
  if (app.variant === 'beta' || !app.updatesEnabled)
    return { version, update: t('settings.about.localBuild', { name }) };
  if (app.embedded || !app.updateId)
    return { version, update: t('settings.about.embedded') };

  const id = shortUpdateId(app.updateId);
  const date = app.updateCreatedAt
    ? shortDate(todayKey(app.updateCreatedAt), locale)
    : null;
  // The store channel goes unsaid; testers see theirs.
  const channel =
    app.channel && app.channel !== 'production' ? app.channel : null;
  const parts = [t('settings.about.update', { id }), date, channel].filter(
    (part): part is string => Boolean(part),
  );
  return { version, update: parts.join(' · ') };
}
