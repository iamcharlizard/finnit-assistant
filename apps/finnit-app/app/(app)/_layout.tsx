import * as React from 'react';
import { Redirect, Stack, useRouter } from 'expo-router';

import { LenderPaymentHost } from '@/components/debts/lender-payment/lender-payment-host';
import { SyncSheetHost } from '@/components/offline/sync-sheet-host';
import { useAuth } from '@/contexts/AuthContext';
import { decideOnboarding } from '@/lib/onboarding/onboarding';
import { useOnboardingProgress, useOnboardingProgressSync } from '@/lib/onboarding/progress-store';
import { FeaturesProvider } from '@/lib/features/features-provider';
import { AmountsVisibilityProvider } from '@/lib/privacy/amounts-visibility';
import { DisplayPreferencesProvider } from '@/lib/preferences/display-preferences';
import { useSyncNotices } from '@/lib/offline/use-sync-notices';
import { usePushNotifications } from '@/lib/push/use-push';
import { useWidgetSync } from '@/lib/widget/use-widget-sync';
import { useToken } from '@finnit/ui-native/theme/theme-root';

/** Detail screens pushed over the tabs (declared, as Expo Router 58 expects). */
const PUSHED_ROUTES = [
  'accounts/[accountId]',
  'card-period/[accountId]/[statementDate]',
  'planning/debts/[id]',
  'planning/goals/[goalId]',
  'payments/[expenseId]',
  'statements/[id]',
  'settings/banks',
  'settings/movements',
  'settings/notifications',
  'settings/security',
  'settings/account',
  'settings/appearance',
  'settings/help',
  'settings/categories',
  'settings/aliases',
  'connect-bank',
  'advisor/index',
  'advisor/[id]',
] as const;

/**
 * Everything behind the session. Without one, back to login (like the
 * web's proxy). The tabs show the bottom bar; detail screens push over
 * them; sheets (Más, new movement, a movement's detail) slide up.
 */
/** Corners of the sheets that fit their content (iOS 26 floats them, rounder suits them). */
const FIT_SHEET_RADIUS = 52;

/** How long the welcome slides wait for the server's onboarding progress (ms). */
const PROGRESS_WAIT = 1500;

export default function AppLayout() {
  const { status, user } = useAuth();
  const router = useRouter();
  // Sheets that fit their content: iOS 26 floats them off the screen's
  // edges and sizes them past the content, so the sheet itself is painted
  // (a transparent one left its bottom showing the screen behind). One
  // radius all around: the native sheet draws its own outline and shadow.
  const fitSheetBackground = useToken('--popover');
  useWidgetSync();
  // Pushes: this device registered while signed in, taps open their screen.
  usePushNotifications(status === 'signedIn' && Boolean(user));

  // "Configura tu cuenta": the progress loads (and marks made offline go) here.
  useOnboardingProgressSync();
  // Toasts for refused changes, conflicts and files of the offline copy.
  useSyncNotices();
  const { progress } = useOnboardingProgress();
  // Without this user's server progress yet, wait a moment for it before
  // trusting the device alone (they may have seen the slides elsewhere).
  const [waited, setWaited] = React.useState(false);
  React.useEffect(() => {
    const timer = setTimeout(() => setWaited(true), PROGRESS_WAIT);
    return () => clearTimeout(timer);
  }, [user?.id]);
  const welcomeSeenAt = progress?.welcomeSeenAt ?? null;
  const progressKnown = progress !== null;

  // First sign-in (on this device and the server): the welcome slides
  // (then the tour), checked once per user and app start.
  const checked = React.useRef<string | null>(null);
  React.useEffect(() => {
    if (status !== 'signedIn' || !user || checked.current === user.id) return;
    if (!progressKnown && !waited) return;
    if (decideOnboarding(welcomeSeenAt, progressKnown) !== 'show') {
      checked.current = user.id;
      return;
    }
    // After the tabs mount (the slides are a modal over them). Marked as
    // checked only once pushed: a re-render meanwhile tries again.
    const timer = setTimeout(() => {
      checked.current = user.id;
      router.push('/onboarding');
    }, 300);
    return () => clearTimeout(timer);
  }, [status, user, router, welcomeSeenAt, progressKnown, waited]);

  // AnimatedSplash covers the screen meanwhile.
  if (status === 'loading') return null;
  if (status === 'signedOut') return <Redirect href="/login" />;

  return (
    <FeaturesProvider>
      <AmountsVisibilityProvider>
        <DisplayPreferencesProvider>
          <Stack
            screenOptions={{
              headerShown: false,
              contentStyle: { backgroundColor: 'transparent' },
            }}
          >
            <Stack.Screen name="(tabs)" />
            {PUSHED_ROUTES.map((name) => (
              <Stack.Screen key={name} name={name} />
            ))}
            <Stack.Screen
              name="new-entry"
              options={{
                presentation: 'formSheet',
                // Full height: below it iOS 26 floats the sheet off the screen's
                // edges and lifts it to full height when the keyboard opens.
                sheetAllowedDetents: [1],
                sheetGrabberVisible: true,
                sheetCornerRadius: 28,
                contentStyle: { backgroundColor: 'transparent' },
              }}
            />
            {(['screenshot-import', 'screenshot/[id]'] as const).map((name) => (
              <Stack.Screen
                key={name}
                name={name}
                options={{
                  // Like new-entry: full height, so the review's list has room.
                  presentation: 'formSheet',
                  sheetAllowedDetents: [1],
                  sheetGrabberVisible: true,
                  sheetCornerRadius: 28,
                  contentStyle: { backgroundColor: 'transparent' },
                }}
              />
            ))}
            <Stack.Screen
              name="transaction/[id]"
              options={{
                // A movement's detail rises from below, over the list it came
                // from, as tall as its content (capped by the screen itself).
                presentation: 'formSheet',
                sheetAllowedDetents: 'fitToContents',
                sheetGrabberVisible: true,
                sheetCornerRadius: FIT_SHEET_RADIUS,
                contentStyle: { backgroundColor: fitSheetBackground },
              }}
            />
            <Stack.Screen
              name="new-debt"
              options={{
                presentation: 'formSheet',
                // Full height: below it iOS 26 floats the sheet off the screen's
                // edges and lifts it to full height when the keyboard opens.
                sheetAllowedDetents: [1],
                sheetGrabberVisible: true,
                sheetCornerRadius: 28,
                contentStyle: { backgroundColor: 'transparent' },
              }}
            />
            <Stack.Screen
              name="notifications"
              options={{
                // Opened from Inicio's bell: the list rises over Inicio.
                presentation: 'formSheet',
                sheetAllowedDetents: [1],
                sheetGrabberVisible: true,
                sheetCornerRadius: 28,
                contentStyle: { backgroundColor: 'transparent' },
              }}
            />
            <Stack.Screen
              name="profile"
              options={{
                presentation: 'formSheet',
                sheetAllowedDetents: 'fitToContents',
                sheetGrabberVisible: true,
                sheetCornerRadius: FIT_SHEET_RADIUS,
                contentStyle: { backgroundColor: fitSheetBackground },
              }}
            />
            {(['privacy-unlock', 'privacy-reset'] as const).map((name) => (
              <Stack.Screen
                key={name}
                name={name}
                options={{
                  // privacy-reset: the "Olvidé mi PIN" email's link (app/+native-intent.tsx).
                  presentation: 'formSheet',
                  sheetAllowedDetents: 'fitToContents',
                  sheetGrabberVisible: true,
                  sheetCornerRadius: FIT_SHEET_RADIUS,
                  contentStyle: { backgroundColor: fitSheetBackground },
                }}
              />
            ))}
            <Stack.Screen
              name="guide/[key]"
              options={{
                // A "Configura tu cuenta" guide: its pages need a fixed height.
                presentation: 'formSheet',
                sheetAllowedDetents: [0.8],
                sheetGrabberVisible: true,
                sheetCornerRadius: 28,
                contentStyle: { backgroundColor: fitSheetBackground },
              }}
            />
            <Stack.Screen
              name="advisor-block"
              options={{
                // An advisor block full screen (the block comes from lib/advisor/block-store).
                presentation: 'fullScreenModal',
                animation: 'slide_from_bottom',
              }}
            />
            <Stack.Screen
              name="onboarding"
              options={{
                presentation: 'fullScreenModal',
                gestureEnabled: false,
                animation: 'fade',
              }}
            />
            <Stack.Screen
              name="more"
              options={{
                presentation: 'formSheet',
                sheetAllowedDetents: 'fitToContents',
                sheetGrabberVisible: true,
                sheetCornerRadius: FIT_SHEET_RADIUS,
                contentStyle: { backgroundColor: fitSheetBackground },
              }}
            />
          </Stack>
          {/* "Pagar a …" asked for by a route sheet that closed first (new entry). */}
          <LenderPaymentHost />
          {/* The sync sheet a toast's "Revisar" / "Resolver" opens. */}
          <SyncSheetHost />
        </DisplayPreferencesProvider>
      </AmountsVisibilityProvider>
    </FeaturesProvider>
  );
}
