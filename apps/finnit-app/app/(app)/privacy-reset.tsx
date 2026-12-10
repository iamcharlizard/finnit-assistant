import * as React from 'react';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTranslations } from 'use-intl';
import { KeyRound } from 'lucide-react-native';

import { PIN_MAX, PIN_MIN, RESET_PRIVACY_PIN_MUTATION, isPinResetLinkInvalid, isValidPin, pinInput } from '@finnit/core/privacy/pin';
import { requestErrorMessage } from '@finnit/core/graphql/request';
import { TwView } from '@finnit/ui-native/lib/tw';
import { Button } from '@finnit/ui-native/components/ui/button';
import { Icon } from '@finnit/ui-native/components/ui/icon';
import { Input } from '@finnit/ui-native/components/ui/input';
import { Text } from '@finnit/ui-native/components/ui/text';
import { toast } from '@finnit/ui-native/components/ui/toaster';

import { ForgotPinButton } from '@/components/privacy/forgot-pin-button';
import { useGql } from '@/lib/graphql/runner';
import { useLocalizer } from '@/lib/i18n/i18n-provider';

/**
 * The "Olvidé mi PIN" email's link opened in the app: the web's
 * /settings/privacy/reset?token= arrives here (app/+native-intent.tsx).
 * Behind the session: the link is the signed-in user's own.
 */
export default function PrivacyReset() {
  const t = useTranslations('privacy');
  const { t: translate } = useLocalizer();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const gql = useGql();
  const { token } = useLocalSearchParams<{ token?: string }>();
  const validToken = typeof token === 'string' && /^[\w-]{20,100}$/.test(token) ? token : null;
  const [pin, setPin] = React.useState('');
  const [repeat, setRepeat] = React.useState('');
  const [error, setError] = React.useState<string | null>(null);
  const [linkInvalid, setLinkInvalid] = React.useState(!validToken);
  const [saving, setSaving] = React.useState(false);

  const close = () => (router.canGoBack() ? router.back() : router.replace('/dashboard'));

  async function submit() {
    if (!validToken) return;
    if (!isValidPin(pin)) return setError(t('pinDialog.errors.length', { min: PIN_MIN, max: PIN_MAX }));
    if (pin !== repeat) return setError(t('pinDialog.errors.mismatch'));
    setSaving(true);
    setError(null);
    try {
      await gql(RESET_PRIVACY_PIN_MUTATION, { token: validToken, pin });
      toast.success(t('reset.doneTitle'), { description: t('reset.doneDescription') });
      close();
    } catch (e) {
      if (isPinResetLinkInvalid(e)) setLinkInvalid(true);
      else setError(requestErrorMessage(e, translate));
      setSaving(false);
    }
  }

  return (
    <TwView className="gap-4 bg-popover px-9 pt-9" style={{ paddingBottom: Math.max(32, insets.bottom) }}>
      <TwView className="flex-row items-center gap-2">
        <Icon icon={KeyRound} size={20} color="--brand-ink" />
        <Text accessibilityRole="header" weight="bold" className="text-lg">
          {linkInvalid ? t('reset.invalidTitle') : t('reset.title')}
        </Text>
      </TwView>
      {linkInvalid ? (
        <>
          <Text className="text-sm text-on-surface-variant">{t('pinDialog.errors.link')}</Text>
          <ForgotPinButton />
        </>
      ) : (
        <>
          <Text className="text-sm text-on-surface-variant">{t('reset.description')}</Text>
          <Input
            label={t('pinDialog.new')}
            value={pin}
            onChangeText={(v) => setPin(pinInput(v))}
            keyboardType="number-pad"
            secureTextEntry
            autoFocus
            textContentType="oneTimeCode"
          />
          <Input
            label={t('pinDialog.repeat')}
            value={repeat}
            onChangeText={(v) => setRepeat(pinInput(v))}
            keyboardType="number-pad"
            secureTextEntry
            textContentType="oneTimeCode"
            returnKeyType="go"
            onSubmitEditing={submit}
            error={error ?? undefined}
          />
          <Button label={saving ? t('pinDialog.saving') : t('pinDialog.save')} onPress={submit} disabled={saving} className="w-full" />
        </>
      )}
    </TwView>
  );
}
