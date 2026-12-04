import Constants from 'expo-constants';

/**
 * Which app this build is: the App Store one (`production`, "Finnit"), the
 * local Release builds (`beta`, "Finnit Beta") or the local Debug builds
 * (`development`, "Finnit Dev"), installed side by side on the same phone.
 * Decided by APP_VARIANT in app.config.ts, which writes it to
 * `extra.appVariant`; never hardcode the scheme or the App Group, read them
 * here.
 */
export interface AppVariantInfo {
  variant: 'production' | 'beta' | 'development';
  /** The widget's App Group (expo-widgets reads it natively from Info.plist). */
  appGroup: string;
  /** The deep link scheme (`finnitapp` / `finnitapp-beta` / `finnitapp-dev`). */
  scheme: string;
}

const PRODUCTION: AppVariantInfo = {
  variant: 'production',
  appGroup: 'group.com.karlhub.finnitapp',
  scheme: 'finnitapp',
};

const extra = Constants.expoConfig?.extra as
  | { appVariant?: AppVariantInfo }
  | undefined;

export const APP_VARIANT: AppVariantInfo = extra?.appVariant ?? PRODUCTION;
