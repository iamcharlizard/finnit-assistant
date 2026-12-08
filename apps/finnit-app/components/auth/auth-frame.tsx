import * as React from 'react';
import { KeyboardAvoidingView, Platform } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Image } from 'expo-image';
import { useRouter } from 'expo-router';
import { useTranslations } from 'use-intl';
import { ArrowLeft } from 'lucide-react-native';

import { TwPressable, TwScrollView, TwView } from '@finnit/ui-native/lib/tw';
import { useAppTheme } from '@finnit/ui-native/theme/theme-root';
import { Icon } from '@finnit/ui-native/components/ui/icon';
import { BodyMd, HeadlineLg } from '@finnit/ui-native/components/ui/typography';

const LOGO_LIGHT = require('../../assets/images/brand/finnit-logo-light.png');
const LOGO_DARK = require('../../assets/images/brand/finnit-logo-dark.png');

/**
 * The public auth screens' frame (forgot / reset password), like the login:
 * logo, title and description over a glass card; a back arrow to the login.
 */
export function AuthFrame({
  title,
  description,
  children,
}: {
  title: string;
  description?: string;
  children: React.ReactNode;
}) {
  const t = useTranslations('login.forgot');
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { scheme } = useAppTheme();
  const dark = scheme === 'dark';

  const back = () => (router.canGoBack() ? router.back() : router.replace('/login'));

  return (
    <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1 }}>
      <TwPressable
        accessibilityRole="button"
        accessibilityLabel={t('backToLogin')}
        onPress={back}
        className="absolute left-2 z-10 size-12 items-center justify-center"
        style={{ top: insets.top + 4 }}
      >
        <Icon icon={ArrowLeft} size={22} color="--on-background" />
      </TwPressable>
      <TwScrollView
        keyboardShouldPersistTaps="handled"
        alwaysBounceVertical={false}
        contentContainerClassName="flex-grow items-center justify-center px-4"
        contentContainerStyle={{ paddingTop: insets.top + 56, paddingBottom: insets.bottom + 16 }}
      >
        <TwView className="w-full" style={{ maxWidth: 440 }}>
          <TwView className="mb-6 items-center">
            <Image
              source={dark ? LOGO_DARK : LOGO_LIGHT}
              accessibilityLabel="Finnit"
              contentFit="contain"
              style={{ width: 152, height: 48, marginBottom: 16 }}
            />
            <HeadlineLg accessibilityRole="header" className="text-center text-accent-neon">
              {title}
            </HeadlineLg>
            {description ? <BodyMd className="mt-2 text-center text-on-surface-variant">{description}</BodyMd> : null}
          </TwView>
          <TwView
            className="gap-4 rounded-[28px] border border-glass-border bg-glass p-6"
            style={{ boxShadow: dark ? '0 8px 40px rgba(0, 0, 0, 0.5)' : '0 8px 32px rgba(0, 0, 0, 0.06)' }}
          >
            {children}
          </TwView>
        </TwView>
      </TwScrollView>
    </KeyboardAvoidingView>
  );
}
