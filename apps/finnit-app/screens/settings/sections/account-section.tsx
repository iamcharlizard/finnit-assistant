import * as React from 'react';
import { Alert } from 'react-native';
import * as WebBrowser from 'expo-web-browser';
import { useTranslations } from 'use-intl';
import { FileText, LifeBuoy, Trash2, UserRound } from 'lucide-react-native';

import { intlLocale } from '@finnit/core/i18n/locales';
import { SettingRow } from '@finnit/ui-native/components/settings/setting-row';
import { SettingsSection } from '@finnit/ui-native/components/settings/settings-section';
import { Text } from '@finnit/ui-native/components/ui/text';
import { toast } from '@finnit/ui-native/components/ui/toaster';

import {
  useAuth,
  type AppleLinkOutcome,
  type AuthUser,
} from '@/contexts/AuthContext';
import { isAppleSignInAvailable } from '@/lib/apple-signin';
import { useLocale } from '@/lib/i18n/i18n-provider';

import { GoogleRow } from './account/google-row';
import { PasswordRow } from './account/password-row';

/** Days between "Eliminar mi cuenta" and the purge (the API's ACCOUNT_DELETION_GRACE_DAYS). */
const DELETION_GRACE_DAYS = 30;

/** The public privacy notice (the web's /privacy); without it the row is hidden. */
const PRIVACY_URL = process.env.EXPO_PUBLIC_PRIVACY_URL;

/** The public help and support page (the web's /support); without it the row is hidden. */
const SUPPORT_URL = process.env.EXPO_PUBLIC_SUPPORT_URL;

/** Cuenta: the password, link or unlink Google and Apple, the privacy notice, help and support, delete the account. */
export function AccountSection({ user }: { user: AuthUser }) {
  const ta = useTranslations('settings.account');
  const tc = useTranslations('common');
  const { linkApple, unlinkApple, requestAccountDeletion } = useAuth();
  const { locale } = useLocale();
  const [appleAvailable, setAppleAvailable] = React.useState(false);
  const [appleBusy, setAppleBusy] = React.useState(false);
  const [deleting, setDeleting] = React.useState(false);
  React.useEffect(() => {
    void isAppleSignInAvailable().then(setAppleAvailable);
  }, []);

  function showAppleOutcome(
    outcome: AppleLinkOutcome,
    done: 'linked_toast' | 'unlinked_toast',
  ) {
    if (outcome.cancelled) return;
    if (outcome.error) {
      const title = ta(
        done === 'linked_toast'
          ? 'toasts.appleLinkFailed'
          : 'toasts.appleUnlinkFailed',
      );
      toast.error(title, { description: ta(`apple.errors.${outcome.error}`) });
    } else toast.success(ta(`apple.${done}`));
  }

  async function toggleApple() {
    if (!user.hasApple) {
      setAppleBusy(true);
      showAppleOutcome(await linkApple(), 'linked_toast');
      setAppleBusy(false);
      return;
    }
    Alert.alert(ta('apple.unlinkTitle'), ta('apple.unlinkMessage'), [
      { text: tc('cancel'), style: 'cancel' },
      {
        text: ta('apple.unlink'),
        style: 'destructive',
        onPress: async () => {
          setAppleBusy(true);
          showAppleOutcome(await unlinkApple(), 'unlinked_toast');
          setAppleBusy(false);
        },
      },
    ]);
  }

  function confirmDeletion() {
    Alert.alert(
      ta('delete.confirmTitle'),
      ta('delete.confirmMessage', { days: DELETION_GRACE_DAYS }),
      [
        { text: tc('cancel'), style: 'cancel' },
        {
          text: ta('delete.confirm'),
          style: 'destructive',
          onPress: async () => {
            setDeleting(true);
            const deletion = await requestAccountDeletion();
            if (!deletion) {
              setDeleting(false);
              toast.error(ta('toasts.deleteFailed'), {
                description: ta('delete.error'),
              });
              return;
            }
            // Signed out by now: the alert shows over the login screen.
            const date = new Intl.DateTimeFormat(intlLocale(locale), {
              dateStyle: 'long',
            }).format(new Date(deletion.deleteAfter));
            Alert.alert(
              ta('delete.doneTitle'),
              ta('delete.doneMessage', { date }),
            );
          },
        },
      ],
    );
  }

  return (
    <SettingsSection
      title={ta('section')}
      icon={UserRound}
      iconColor="var(--brand)"
    >
      <PasswordRow user={user} />
      <GoogleRow user={user} />
      {appleAvailable || user.hasApple ? (
        <SettingRow
          label={ta('apple.label')}
          description={ta(user.hasApple ? 'apple.linked' : 'apple.notLinked')}
          icon={UserRound}
          onPress={
            appleBusy || !appleAvailable ? undefined : () => void toggleApple()
          }
        >
          {user.hasApple ? (
            <Text weight="medium" className="text-[13px] text-income">
              ✓
            </Text>
          ) : null}
        </SettingRow>
      ) : null}
      {PRIVACY_URL ? (
        <SettingRow
          label={ta('privacyPolicy.label')}
          description={ta('privacyPolicy.description')}
          icon={FileText}
          onPress={() => void WebBrowser.openBrowserAsync(PRIVACY_URL)}
        />
      ) : null}
      {SUPPORT_URL ? (
        <SettingRow
          label={ta('support.label')}
          description={ta('support.description')}
          icon={LifeBuoy}
          onPress={() => void WebBrowser.openBrowserAsync(SUPPORT_URL)}
        />
      ) : null}
      <SettingRow
        label={ta('delete.label')}
        description={ta('delete.description', { days: DELETION_GRACE_DAYS })}
        icon={Trash2}
        onPress={deleting ? undefined : confirmDeletion}
      />
    </SettingsSection>
  );
}
