import * as React from 'react';
import { useRouter } from 'expo-router';
import { useTranslations } from 'use-intl';
import { AtSign, MailCheck } from 'lucide-react-native';

import {
  PASSWORD_RESET_LINK_MINUTES,
  requestPasswordReset,
  validateForgotEmail,
  type ForgotPasswordError,
} from '@finnit/core/account/password-reset';
import { GraphqlRequestError, NETWORK_ERROR } from '@finnit/core/graphql/request';
import { TwView } from '@finnit/ui-native/lib/tw';
import { Button } from '@finnit/ui-native/components/ui/button';
import { Icon } from '@finnit/ui-native/components/ui/icon';
import { Input } from '@finnit/ui-native/components/ui/input';
import { Text } from '@finnit/ui-native/components/ui/text';

import { AuthFrame } from '@/components/auth/auth-frame';
import { useGql } from '@/lib/graphql/runner';

function errorOf(error: unknown): ForgotPasswordError {
  if (!(error instanceof GraphqlRequestError)) return 'failed';
  if (error.code === 'TOO_MANY_REQUESTS') return 'tooManyAttempts';
  return error.code === NETWORK_ERROR ? 'unavailable' : 'failed';
}

/**
 * "¿Olvidaste tu contraseña?" (the web's /forgot-password): emails a reset
 * link. The answer never says whether the email is registered.
 */
export function ForgotPasswordScreen({ initialEmail }: { initialEmail?: string }) {
  const t = useTranslations('login');
  const router = useRouter();
  const gql = useGql();
  const [email, setEmail] = React.useState(initialEmail ?? '');
  const [error, setError] = React.useState<ForgotPasswordError | null>(null);
  const [sending, setSending] = React.useState(false);
  const [sent, setSent] = React.useState(false);

  async function submit() {
    const invalid = validateForgotEmail(email);
    if (invalid) {
      setError(invalid);
      return;
    }
    setError(null);
    setSending(true);
    try {
      await requestPasswordReset(gql, email);
      setSent(true);
    } catch (e) {
      setError(errorOf(e));
    } finally {
      setSending(false);
    }
  }

  const toLogin = () => (router.canGoBack() ? router.back() : router.replace('/login'));

  if (sent) {
    return (
      <AuthFrame title={t('forgot.sentTitle')}>
        <TwView className="items-center gap-3">
          <Icon icon={MailCheck} size={40} color="--accent-neon" />
          <Text accessibilityRole="alert" className="text-center text-sm text-on-surface-variant">
            {t('forgot.sent', { minutes: PASSWORD_RESET_LINK_MINUTES })}
          </Text>
        </TwView>
        <Button label={t('forgot.backToLogin')} variant="outline" onPress={toLogin} className="w-full rounded-[14px]" />
      </AuthFrame>
    );
  }

  return (
    <AuthFrame title={t('forgot.title')} description={t('forgot.description')}>
      <Input
        label={t('email')}
        icon={AtSign}
        value={email}
        onChangeText={setEmail}
        placeholder={t('emailPlaceholder')}
        keyboardType="email-address"
        autoCapitalize="none"
        autoCorrect={false}
        autoComplete="email"
        textContentType="emailAddress"
        autoFocus={!initialEmail}
        returnKeyType="send"
        onSubmitEditing={submit}
        error={error ? t(`forgot.errors.${error}`) : undefined}
        className="min-h-14 rounded-[14px]"
      />
      <Button
        label={sending ? t('forgot.submitting') : t('forgot.submit')}
        size="lg"
        variant="secondary"
        onPress={submit}
        disabled={sending}
        className="w-full rounded-[14px]"
      />
    </AuthFrame>
  );
}
