import { Appearance } from 'react-native';

import { isAppTheme, type AppTheme } from '@finnit/core/theme/app-theme';

import { readItem } from '@/lib/session/storage';
import { isAppearance } from './appearance';
import { APP_THEME } from './app-theme';

type ColorScheme = 'light' | 'dark';

/**
 * The palette and light/dark the app opens with, read synchronously from
 * the device before any provider mounts (the launch splash uses it): the
 * user's saved choices, else the app's palette and the system's scheme.
 */
export function launchTheme(): { theme: AppTheme; scheme: ColorScheme } {
  const savedTheme = readItem('themePreview');
  const savedAppearance = readItem('appearance');
  const appearance = isAppearance(savedAppearance) ? savedAppearance : 'system';
  const system: ColorScheme =
    Appearance.getColorScheme() === 'dark' ? 'dark' : 'light';
  return {
    theme: isAppTheme(savedTheme) ? savedTheme : APP_THEME,
    scheme: appearance === 'system' ? system : appearance,
  };
}

/** Light or dark of the native splash (app.json), which only follows the system. */
export function nativeSplashScheme(): ColorScheme {
  return Appearance.getColorScheme() === 'dark' ? 'dark' : 'light';
}
