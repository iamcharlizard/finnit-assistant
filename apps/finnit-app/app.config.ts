import type { ConfigContext, ExpoConfig } from 'expo/config';
import { AndroidConfig, withStringsXml } from 'expo/config-plugins';

import en from './locales/en.json';
import es from './locales/es.json';

/**
 * Dynamic config on top of app.json (Expo passes it in as `config`).
 *
 * Variants (APP_VARIANT), three apps that live side by side on one phone:
 * - `production` (the default, what app.json says): "Finnit", the App Store /
 *   TestFlight app.
 * - `beta`: "Finnit Beta", the local Release builds (`pnpm app:install` →
 *   Release).
 * - `development`: "Finnit Dev", the local Debug builds served by Metro
 *   (`pnpm app:install` → Debug, `pnpm start`).
 * Beta and Dev have their own bundle id, App Group, URL scheme and badged
 * icon, and no OTA updates. `scripts/app.mjs` sets the variant for local
 * installs, `pnpm start` and `pnpm prebuild`; eas.json sets it per profile.
 * Everything that differs between them is decided here and nowhere else; the
 * app reads it back through `lib/app-variant.ts` (expo-constants).
 *
 * Each variant has its own env file with the same variable names
 * (.env.development, .env.preview for Beta, .env.production; see
 * .env.example), loaded by `scripts/app.mjs` locally and by EAS's
 * environment of the same name in the cloud, so the values read here are
 * already this variant's.
 *
 * Google Sign-In needs the reversed iOS client id registered as a URL scheme
 * on iOS. We only add the library's config plugin when
 * EXPO_PUBLIC_GOOGLE_IOS_URL_SCHEME is set, so the app still builds (without
 * Google sign-in) when Google is not configured.
 */

export type AppVariant = 'production' | 'beta' | 'development';

/** What a variant changes. Production's values are app.json's. */
interface VariantSettings {
  variant: AppVariant;
  displayName: string;
  bundleIdentifier: string;
  scheme: string;
  appGroup: string;
  icon: string;
  adaptiveIcon: string;
}

const PRODUCTION: VariantSettings = {
  variant: 'production',
  displayName: 'Finnit',
  bundleIdentifier: 'com.karlhub.finnitapp',
  scheme: 'finnitapp',
  appGroup: 'group.com.karlhub.finnitapp',
  icon: './assets/images/brand/finnit-icon-1024.png',
  adaptiveIcon: './assets/images/brand/finnit-adaptive-icon-1024.png',
};

const DEVELOPMENT: VariantSettings = {
  variant: 'development',
  displayName: 'Finnit Dev',
  bundleIdentifier: 'com.karlhub.finnitapp.dev',
  scheme: 'finnitapp-dev',
  appGroup: 'group.com.karlhub.finnitapp.dev',
  // Drawn by scripts/dev-icon.mjs from the brand icons (committed).
  icon: './assets/images/brand/dev/finnit-icon-dev-1024.png',
  adaptiveIcon: './assets/images/brand/dev/finnit-adaptive-icon-dev-1024.png',
};

const BETA: VariantSettings = {
  variant: 'beta',
  displayName: 'Finnit Beta',
  bundleIdentifier: 'com.karlhub.finnitapp.beta',
  scheme: 'finnitapp-beta',
  appGroup: 'group.com.karlhub.finnitapp.beta',
  // Drawn by scripts/dev-icon.mjs from the brand icons (committed).
  icon: './assets/images/brand/beta/finnit-icon-beta-1024.png',
  adaptiveIcon: './assets/images/brand/beta/finnit-adaptive-icon-beta-1024.png',
};

const VARIANTS: Record<AppVariant, VariantSettings> = {
  production: PRODUCTION,
  beta: BETA,
  development: DEVELOPMENT,
};

/** EAS project (app.json `extra.eas.projectId`); EAS Update serves from it. */
const EAS_PROJECT_ID = '856b39c9-6141-4028-b31d-ada51a3acb76';

/**
 * Web paths that open the app instead of the browser (the reset emails'
 * links). The web's /.well-known files (APPLE_APP_IDS, ANDROID_APP_LINKS)
 * list the same paths; app/+native-intent.tsx routes them.
 */
const APP_LINK_PATHS = ['/reset-password', '/settings/privacy/reset'];

/**
 * The web host whose links this variant opens: EXPO_PUBLIC_WEB_URL (the web
 * of the API this variant talks to, since that API's WEB_APP_URL builds the
 * links), else finnit.app for production. None: no universal links.
 */
function webLinkHost(v: VariantSettings): string | null {
  const url =
    process.env.EXPO_PUBLIC_WEB_URL?.trim() ||
    (v.variant === 'production' ? 'https://finnit.app' : '');
  if (!url) return null;
  try {
    return new URL(url).host;
  } catch {
    throw new Error(`EXPO_PUBLIC_WEB_URL is not a URL ("${url}")`);
  }
}

const WIDGETS_PLUGIN = 'expo-widgets';
const WIDGETS_TARGET = 'ExpoWidgetsTarget';

function appVariant(): VariantSettings {
  const value = process.env.APP_VARIANT ?? 'production';
  const names = Object.keys(VARIANTS) as AppVariant[];
  const name = names.find((n) => n === value);
  if (name) return VARIANTS[name];
  throw new Error(
    `APP_VARIANT must be one of ${names.join(', ')} (got "${value}")`,
  );
}

type PluginEntry = NonNullable<ExpoConfig['plugins']>[number];

/** expo-widgets' options with this variant's widget bundle id and App Group. */
function widgetsPlugin(plugin: PluginEntry, v: VariantSettings): PluginEntry {
  if (!Array.isArray(plugin) || plugin[0] !== WIDGETS_PLUGIN) return plugin;
  return [
    WIDGETS_PLUGIN,
    {
      ...(plugin[1] as Record<string, unknown>),
      bundleIdentifier: `${v.bundleIdentifier}.${WIDGETS_TARGET}`,
      groupIdentifier: v.appGroup,
    },
  ];
}

/** The native strings app.json points to (locales/*.json). */
const LOCALE_STRINGS: Record<string, { ios?: Record<string, unknown> }> = {
  es,
  en,
};

/**
 * The locales with this variant's home screen name: their CFBundleDisplayName
 * wins over Info.plist's, so Beta and Dev pass them as objects.
 */
function locales(
  config: Partial<ExpoConfig>,
  v: VariantSettings,
): ExpoConfig['locales'] {
  if (v.variant === 'production' || !config.locales) return config.locales;
  return Object.fromEntries(
    Object.entries(config.locales).map(([lang, source]) => {
      const strings =
        typeof source === 'string' ? LOCALE_STRINGS[lang] : source;
      if (!strings)
        throw new Error(
          `app.config.ts: add locales/${lang}.json to LOCALE_STRINGS`,
        );
      return [
        lang,
        {
          ...strings,
          ios: { ...strings.ios, CFBundleDisplayName: v.displayName },
        },
      ];
    }),
  );
}

/**
 * Android's launcher label is `name` (also the iOS project's folder name, so
 * that stays): Beta and Dev only rename the label.
 */
function withAndroidLabel(config: ExpoConfig, label: string): ExpoConfig {
  return withStringsXml(config, (cfg) => {
    cfg.modResults = AndroidConfig.Strings.setStringItem(
      [
        AndroidConfig.Resources.buildResourceItem({
          name: 'app_name',
          value: label,
        }),
      ],
      cfg.modResults,
    );
    return cfg;
  });
}

export default ({ config }: ConfigContext): ExpoConfig => {
  const v = appVariant();
  const iosUrlScheme = process.env.EXPO_PUBLIC_GOOGLE_IOS_URL_SCHEME || undefined;
  // Beta and Dev: the apps installed from this Mac.
  const local = v.variant !== 'production';
  const widgetBundleId = `${v.bundleIdentifier}.${WIDGETS_TARGET}`;
  // Universal links (iOS) and App Links (Android) for the reset emails.
  const linkHost = webLinkHost(v);

  const extra = config.extra ?? {};
  const appExtensions = (
    (extra.eas?.build?.experimental?.ios?.appExtensions ?? []) as {
      targetName: string;
    }[]
  ).map((ext) =>
    ext.targetName === WIDGETS_TARGET
      ? {
          ...ext,
          bundleIdentifier: widgetBundleId,
          entitlements: {
            'com.apple.security.application-groups': [v.appGroup],
          },
        }
      : ext,
  );

  const result: ExpoConfig = {
    ...config,
    name: config.name ?? 'finnit-app',
    slug: config.slug ?? 'finnit-app',
    scheme: v.scheme,
    icon: v.icon,
    locales: locales(config, v),
    ios: {
      ...config.ios,
      bundleIdentifier: v.bundleIdentifier,
      ...(linkHost
        ? {
            associatedDomains: [
              ...(config.ios?.associatedDomains ?? []),
              `applinks:${linkHost}`,
            ],
          }
        : {}),
      ...(local
        ? {
            infoPlist: {
              ...config.ios?.infoPlist,
              CFBundleDisplayName: v.displayName,
            },
          }
        : {}),
    },
    android: {
      ...config.android,
      package: v.bundleIdentifier,
      ...(linkHost
        ? {
            intentFilters: [
              ...(config.android?.intentFilters ?? []),
              {
                action: 'VIEW',
                autoVerify: true,
                data: APP_LINK_PATHS.map((pathPrefix) => ({
                  scheme: 'https',
                  host: linkHost,
                  pathPrefix,
                })),
                category: ['BROWSABLE', 'DEFAULT'],
              },
            ],
          }
        : {}),
      adaptiveIcon: {
        ...config.android?.adaptiveIcon,
        foregroundImage: v.adaptiveIcon,
      },
    },
    // Over-the-air updates (EAS Update): only the production variant (the
    // TestFlight / App Store builds, channel `testflight` or `production` set
    // per profile in eas.json). Finnit Beta runs its embedded bundle and
    // Finnit Dev runs from Metro. An update reaches only builds whose native
    // fingerprint matches.
    runtimeVersion: { policy: 'fingerprint' },
    updates: local
      ? { enabled: false }
      : {
          enabled: true,
          url: `https://u.expo.dev/${EAS_PROJECT_ID}`,
          // Check on launch, download in the background, apply on the next
          // cold start (or from the in-app "Reiniciar" banner).
          checkAutomatically: 'ON_LOAD',
          fallbackToCacheTimeout: 0,
        },
    plugins: [
      ...(config.plugins ?? []).map((plugin) => widgetsPlugin(plugin, v)),
      // A build started from Xcode keeps this variant's config.
      ...(local
        ? [
            ['./plugins/with-xcode-app-variant', { variant: v.variant }] as [
              string,
              unknown,
            ],
          ]
        : []),
      ...(iosUrlScheme
        ? [
            ['@react-native-google-signin/google-signin', { iosUrlScheme }] as [
              string,
              unknown,
            ],
          ]
        : []),
    ],
    extra: {
      ...extra,
      // Read by the app (lib/app-variant.ts).
      appVariant: {
        variant: v.variant,
        appGroup: v.appGroup,
        scheme: v.scheme,
      },
      eas: {
        ...extra.eas,
        build: {
          ...extra.eas?.build,
          experimental: {
            ...extra.eas?.build?.experimental,
            ios: { ...extra.eas?.build?.experimental?.ios, appExtensions },
          },
        },
      },
    },
  };
  return local ? withAndroidLabel(result, v.displayName) : result;
};
