import { useRouter } from 'expo-router';
import { useTranslations } from 'use-intl';

import { TwPressable } from '@finnit/ui-native/lib/tw';
import { Text } from '@finnit/ui-native/components/ui/text';

/** The login's "¿Olvidaste tu contraseña?": opens the forgot-password screen with the email typed so far. */
export function ForgotPasswordLink({ email }: { email: string }) {
  const t = useTranslations('login');
  const router = useRouter();
  const typed = email.trim();
  return (
    <TwPressable
      accessibilityRole="link"
      onPress={() => router.push({ pathname: '/forgot-password', params: typed ? { email: typed } : {} })}
      className="min-h-11 justify-center"
    >
      <Text weight="medium" className="text-xs tracking-wide text-accent-neon">
        {t('forgotPassword')}
      </Text>
    </TwPressable>
  );
}
