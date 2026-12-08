import * as React from 'react';
import { Alert } from 'react-native';
import { useTranslations } from 'use-intl';
import { Globe } from 'lucide-react-native';

import { linkGoogle, signInMethodErrorKey, unlinkGoogle } from '@finnit/core/account/sign-in-methods';
import { GraphqlRequestError } from '@finnit/core/graphql/request';
import { SettingRow } from '@finnit/ui-native/components/settings/setting-row';
import { Text } from '@finnit/ui-native/components/ui/text';
import { toast } from '@finnit/ui-native/components/ui/toaster';

import { useAuth, type AuthUser } from '@/contexts/AuthContext';
import { requestGoogleIdToken, signOutFromGoogle } from '@/lib/google-signin';
import { useGql } from '@/lib/graphql/runner';
import { useLocalizer } from '@/lib/i18n/i18n-provider';

/** Conectar cuenta de Google: link one (any email) or unlink it after a confirmation. */
export function GoogleRow({ user }: { user: AuthUser }) {
  const ta = useTranslations('settings.account');
  const tc = useTranslations('common');
  const l = useLocalizer();
  const run = useGql();
  const { refreshUser } = useAuth();
  const [busy, setBusy] = React.useState(false);

  function showError(error: unknown) {
    // FORBIDDEN: Google sign-in isn't configured on the API.
    if (error instanceof GraphqlRequestError && error.code === 'FORBIDDEN') toast.error(ta('google.unavailable'));
    else toast.error(l.t(signInMethodErrorKey(error)));
  }

  async function link() {
    const google = await requestGoogleIdToken();
    if (google.type === 'cancelled') return;
    if (google.type === 'unavailable') return toast.error(ta('google.unavailable'));
    if (google.type === 'error') return toast.error(l.t('settings.account.signIn.errors.failed'));
    try {
      await linkGoogle(run, { idToken: google.idToken });
      await refreshUser();
      toast.success(ta('google.linked_toast'));
    } catch (error) {
      showError(error);
    } finally {
      // Forget the account on the device so the picker shows again next time.
      await signOutFromGoogle();
    }
  }

  async function unlink() {
    try {
      await unlinkGoogle(run);
      await refreshUser();
      toast.success(ta('google.unlinked_toast'));
    } catch (error) {
      showError(error);
    }
  }

  async function busyWhile(action: () => Promise<unknown>) {
    setBusy(true);
    try {
      await action();
    } finally {
      setBusy(false);
    }
  }

  function onPress() {
    if (!user.hasGoogle) return void busyWhile(link);
    Alert.alert(ta('google.unlinkTitle'), ta('google.unlinkMessage'), [
      { text: tc('cancel'), style: 'cancel' },
      { text: ta('google.unlink'), style: 'destructive', onPress: () => void busyWhile(unlink) },
    ]);
  }

  return (
    <SettingRow
      label={ta('google.label')}
      description={ta(user.hasGoogle ? 'google.linked' : 'google.notLinked')}
      icon={Globe}
      onPress={busy ? undefined : onPress}
    >
      {user.hasGoogle ? (
        <Text weight="medium" className="text-[13px] text-income">
          ✓
        </Text>
      ) : null}
    </SettingRow>
  );
}
