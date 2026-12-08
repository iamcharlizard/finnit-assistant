import * as React from 'react';
import { useTranslations } from 'use-intl';

import { REQUEST_PRIVACY_PIN_RESET_MUTATION } from '@finnit/core/privacy/pin';
import { GraphqlRequestError, NETWORK_ERROR } from '@finnit/core/graphql/request';
import { cn } from '@finnit/ui-native/lib/utils';
import { TwPressable, TwView } from '@finnit/ui-native/lib/tw';
import { Text } from '@finnit/ui-native/components/ui/text';
import { toast } from '@finnit/ui-native/components/ui/toaster';

import { useGql } from '@/lib/graphql/runner';
import { useLocalizer } from '@/lib/i18n/i18n-provider';

/**
 * "Olvidé mi PIN" (the web's ForgotPinButton): emails the signed-in user a
 * link to choose a new privacy PIN; the link opens the app when installed.
 * After sending, it says to check the email instead of the button.
 */
export function ForgotPinButton({ className, onSent }: { className?: string; onSent?: () => void }) {
  const t = useTranslations('privacy.forgot');
  const { t: translate } = useLocalizer();
  const gql = useGql();
  const [state, setState] = React.useState<'idle' | 'sending' | 'sent'>('idle');

  async function send() {
    setState('sending');
    try {
      await gql(REQUEST_PRIVACY_PIN_RESET_MUTATION);
      setState('sent');
      toast.success(t('sent'));
      onSent?.();
    } catch (e) {
      setState('idle');
      const offline = e instanceof GraphqlRequestError && e.code === NETWORK_ERROR;
      toast.error(offline ? translate('errors.network') : t('failed'));
    }
  }

  if (state === 'sent') {
    return (
      <TwView className={cn('gap-1 px-1', className)} accessibilityLiveRegion="polite">
        <Text weight="medium" className="text-sm text-on-background">
          {t('sent')}
        </Text>
        <Text className="text-xs text-on-surface-variant">{t('sentHint')}</Text>
      </TwView>
    );
  }

  return (
    <TwPressable
      accessibilityRole="button"
      accessibilityState={{ busy: state === 'sending', disabled: state === 'sending' }}
      disabled={state === 'sending'}
      onPress={send}
      className={cn('min-h-11 justify-center self-start px-1', state === 'sending' && 'opacity-50', className)}
    >
      <Text weight="medium" className="text-sm text-brand-ink">
        {state === 'sending' ? t('sending') : t('button')}
      </Text>
    </TwPressable>
  );
}
