import '@/lib/i18n/intl-polyfills';
// Defines the widget's background refresh (it must load with the bundle).
import { registerWidgetRefresh } from '@/lib/widget/background';
// Defines the offline copy's background sync (it must load with the bundle too).
import { registerOfflineSync } from '@/lib/offline/background';
import '../global.css';

import {
  useFonts,
  Ubuntu_400Regular,
  Ubuntu_500Medium,
  Ubuntu_700Bold,
} from '@expo-google-fonts/ubuntu';
import {
  DarkTheme,
  DefaultTheme,
  Stack,
  ThemeProvider as NavigationTheme,
} from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { View } from 'react-native';
import 'react-native-reanimated';

import { useAppTheme, ThemeRoot } from '@finnit/ui-native/theme/theme-root';
import { MoneyFormatProvider } from '@finnit/ui-native/components/ui/money-input';
import { Toaster } from '@finnit/ui-native/components/ui/toaster';
import { useTranslations } from 'use-intl';

import { AnimatedSplash } from '@/components/shell/animated-splash';
import { UpdateBanner } from '@/components/shell/update-banner';
import { applyStoredToastPosition } from '@/lib/preferences/toast-position';
import { AuthProvider } from '@/contexts/AuthContext';
import { I18nProvider } from '@/lib/i18n/i18n-provider';
import { AppearanceProvider, useAppearance } from '@/lib/theme/appearance';

// The native splash stays until AnimatedSplash draws the same frame.
void SplashScreen.preventAutoHideAsync();
void registerWidgetRefresh();
void registerOfflineSync();

export default function RootLayout() {
  const [loaded] = useFonts({
    Ubuntu: Ubuntu_400Regular,
    'Ubuntu Medium': Ubuntu_500Medium,
    'Ubuntu Bold': Ubuntu_700Bold,
  });

  return (
    <View style={{ flex: 1 }}>
      <I18nProvider>
        <AuthProvider>
          {loaded ? (
            <AppearanceProvider>
              <ThemedApp />
            </AppearanceProvider>
          ) : null}
          {/* Over the app while it loads (the session starts meanwhile). */}
          <AnimatedSplash fontsLoaded={loaded} />
        </AuthProvider>
      </I18nProvider>
    </View>
  );
}

// Where toasts appear: the user's choice on this device (top by default).
applyStoredToastPosition();

function ThemedApp() {
  const { theme } = useAppearance();
  const tt = useTranslations('common.toast');
  return (
    <ThemeRoot theme={theme}>
      <MoneyFormatProvider country="MX">
        <Navigation />
        {/* An OTA update downloaded meanwhile: "Reiniciar" (never automatic). */}
        <UpdateBanner />
        <Toaster labels={{ close: tt('close'), expand: tt('expand'), collapse: tt('collapse') }} />
      </MoneyFormatProvider>
    </ThemeRoot>
  );
}

/**
 * Navigation paints nothing: ThemeRoot draws the app background (Glass's
 * blobs included) behind every screen.
 */
function Navigation() {
  const { scheme, tokens } = useAppTheme();
  const base = scheme === 'dark' ? DarkTheme : DefaultTheme;
  const navigationTheme = {
    ...base,
    colors: {
      ...base.colors,
      background: 'transparent',
      card: tokens['--surface']!,
      text: tokens['--on-background']!,
      border: tokens['--outline']!,
      primary: tokens['--accent-neon']!,
    },
  };
  return (
    <NavigationTheme value={navigationTheme}>
      <Stack
        screenOptions={{
          headerShown: false,
          contentStyle: { backgroundColor: 'transparent' },
        }}
      >
        <Stack.Screen name="index" />
        <Stack.Screen name="login" />
        {/* Public: a forgotten password (the emailed link opens reset-password). */}
        <Stack.Screen name="forgot-password" />
        <Stack.Screen name="reset-password" />
        <Stack.Screen name="(app)" options={{ animation: 'none' }} />
        <Stack.Screen name="dev/theme-preview" />
        <Stack.Screen name="+not-found" options={{ headerShown: true }} />
      </Stack>
      <StatusBar style={scheme === 'dark' ? 'light' : 'dark'} />
    </NavigationTheme>
  );
}
