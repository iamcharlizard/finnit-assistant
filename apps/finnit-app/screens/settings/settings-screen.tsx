import * as React from 'react';
import { useTranslations } from 'use-intl';
import { LogOut } from 'lucide-react-native';

import { TwView } from '@finnit/ui-native/lib/tw';
import { ProfileCard } from '@finnit/ui-native/components/settings/profile-card';
import { Button } from '@finnit/ui-native/components/ui/button';
import { Text } from '@finnit/ui-native/components/ui/text';

import { PushNotificationsSection } from '@/components/settings/push-notifications-section';
import { Screen } from '@/components/shell/screen';
import { useAuth } from '@/contexts/AuthContext';
import { confirmSignOut } from '@/lib/offline/confirm-sign-out';
import { avatarSource } from '@/lib/profile/avatar';

import { AccountSection } from './sections/account-section';
import { AppearanceSection } from './sections/appearance-section';
import { MovementsSection } from './sections/movements-section';
import { SecuritySection } from './sections/security-section';
import { TutorialSection } from './sections/tutorial-section';

/** Configuración: banks, categories and names, security, account, language and appearance, sign out. */
export function SettingsScreen() {
  const t = useTranslations('settings');
  const tpm = useTranslations('profileMenu');
  const tOffline = useTranslations('offline');
  const { user, logout } = useAuth();
  const [signingOut, setSigningOut] = React.useState(false);
  if (!user) return null;

  return (
    <Screen title={tpm('settings')}>
      <TwView className="gap-4">
        <ProfileCard name={user.name} email={user.email} avatarSource={avatarSource(user.avatar)} />
        <MovementsSection />
        <PushNotificationsSection />
        <SecuritySection user={user} />
        <AccountSection user={user} />
        <AppearanceSection />
        <TutorialSection />
        <Button
          variant="destructive"
          size="lg"
          icon={LogOut}
          label={signingOut ? tpm('signingOut') : t('signOut')}
          disabled={signingOut}
          className="mt-4 rounded-[20px]"
          onPress={async () => {
            // Changes or files the server doesn't have yet: sync, keep or delete them first.
            if (!(await confirmSignOut(tOffline))) return;
            setSigningOut(true);
            await logout();
          }}
        />
        <Text className="text-center text-[10px] uppercase tracking-[0.2em] text-on-surface-variant">{t('version')}</Text>
      </TwView>
    </Screen>
  );
}
