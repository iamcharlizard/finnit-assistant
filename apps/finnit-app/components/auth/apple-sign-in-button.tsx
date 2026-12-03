import * as React from 'react';
import { ActivityIndicator } from 'react-native';

import { TwView } from '@finnit/ui-native/lib/tw';
import { useAppTheme } from '@finnit/ui-native/theme/theme-root';

import { isAppleSignInAvailable, loadAppleModule } from '@/lib/apple-signin';

/**
 * Apple's own "Continuar con Apple" button (its Human Interface Guidelines
 * require Apple's look): black in light mode, white in dark. Renders nothing
 * where Sign in with Apple isn't available (Android, or a build without the
 * native module).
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

  const mod = available ? loadAppleModule() : null;
  if (!mod) return null;
  const dark = scheme === 'dark';
  return (
    <TwView className="w-full" style={{ opacity: disabled && !busy ? 0.6 : 1 }}>
      <mod.AppleAuthenticationButton
        buttonType={mod.AppleAuthenticationButtonType.CONTINUE}
        buttonStyle={
          dark
            ? mod.AppleAuthenticationButtonStyle.WHITE
            : mod.AppleAuthenticationButtonStyle.BLACK
        }
        cornerRadius={14}
        style={{ width: '100%', height: 48 }}
        onPress={() => {
          if (!disabled) onPress();
        }}
      />
      {busy ? (
        <TwView
          className="absolute inset-0 items-center justify-center rounded-[14px]"
          style={{ backgroundColor: 'rgba(0, 0, 0, 0.4)' }}
        >
          <ActivityIndicator size="small" color="#ffffff" />
        </TwView>
      ) : null}
    </TwView>
  );
}
