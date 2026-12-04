import * as React from 'react';
import { ActivityIndicator } from 'react-native';
import { useTranslations } from 'use-intl';

import { cn } from '@finnit/ui-native/lib/utils';
import { TwPressable } from '@finnit/ui-native/lib/tw';
import { useAppTheme } from '@finnit/ui-native/theme/theme-root';
import { AppleIcon } from '@finnit/ui-native/components/ui/apple-icon';
import { Text } from '@finnit/ui-native/components/ui/text';

import { isAppleSignInAvailable } from '@/lib/apple-signin';

/**
 * "Continuar con Apple", a custom button with the Google button's size, radius
 * and font (Apple's guidelines allow custom buttons with the Apple logo):
 * black with a white logo and text in light mode, white with black in dark.
 * The sign-in sheet itself still comes from `expo-apple-authentication`.
 * Renders nothing where Sign in with Apple isn't available (Android, or a
 * build without the native module).
 */
export function AppleSignInButton({
  onPress,
  busy,
  disabled,
}: {
  onPress: () => void;
  busy: boolean;
  disabled: boolean;
}) {
  const t = useTranslations('login');
  const { scheme } = useAppTheme();
  const [available, setAvailable] = React.useState(false);
  React.useEffect(() => {
    let active = true;
    void isAppleSignInAvailable().then((value) => {
      if (active) setAvailable(value);
    });
    return () => {
      active = false;
    };
  }, []);

  if (!available) return null;
  // Logo and spinner need plain colors: the opposite of the button's fill.
  const ink = scheme === 'dark' ? '#000000' : '#ffffff';
  return (
    <TwPressable
      accessibilityRole="button"
      accessibilityLabel={t('continueWithApple')}
      accessibilityState={{ busy, disabled }}
      disabled={disabled}
      onPress={onPress}
      className={cn(
        'min-h-12 w-full flex-row items-center justify-center gap-2 rounded-[14px] border border-black bg-black active:opacity-75 dark:border-white dark:bg-white',
        disabled && !busy && 'opacity-60',
      )}
    >
      {busy ? <ActivityIndicator size="small" color={ink} /> : <AppleIcon size={18} color={ink} />}
      <Text weight="medium" className="text-sm text-white dark:text-black">
        {t('continueWithApple')}
      </Text>
    </TwPressable>
  );
}
