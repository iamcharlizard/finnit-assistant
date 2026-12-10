import * as React from 'react';
import { useTranslations } from 'use-intl';

import { REQUEST_PRIVACY_PIN_RESET_MUTATION } from '@finnit/core/privacy/pin';
import { cn } from '@finnit/ui-native/lib/utils';
import { TwPressable } from '@finnit/ui-native/lib/tw';
import { Text } from '@finnit/ui-native/components/ui/text';
import { toast } from '@finnit/ui-native/components/ui/toaster';

import { toastError } from '@/lib/feedback/toasts';
import { useGql } from '@/lib/graphql/runner';
import { useLocalizer } from '@/lib/i18n/i18n-provider';

/**
 * "Olvidé mi PIN" (the web's ForgotPinButton): emails the signed-in user a
 * link to choose a new privacy PIN; the link opens the app when installed.
 * After sending, a toast says to check the email (the button stays, to ask again).
 */
export function ForgotPinButton({ className, onSent }: { className?: string; onSent?: () => void }) {
  const t = useTranslations('privacy.forgot');
  const l = useLocalizer();
  const gql = useGql();
  const [state, setState] = React.useState<'idle' | 'sending'>('idle');

  async function send() {
    setState('sending');
    try {
      await gql(REQUEST_PRIVACY_PIN_RESET_MUTATION);
      toast.success(t('sent'), { description: t('sentHint') });
      onSent?.();
    } catch (e) {
      toastError(l.t('privacy.toasts.forgotFailed'), e, l.t);
    } finally {
      setState('idle');
    }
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
