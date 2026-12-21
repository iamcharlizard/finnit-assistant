import * as React from 'react';
import { useRouter, type Href } from 'expo-router';
import { useTranslations } from 'use-intl';
import {
  Bell,
  CircleHelp,
  Landmark,
  LogOut,
  Paintbrush,
  PiggyBank,
  ShieldCheck,
  Tags,
  UserRound,
  type LucideIcon,
} from 'lucide-react-native';

import { TwView } from '@finnit/ui-native/lib/tw';
import { ProfileCard } from '@finnit/ui-native/components/settings/profile-card';
import { SettingRow } from '@finnit/ui-native/components/settings/setting-row';
import { Button } from '@finnit/ui-native/components/ui/button';

import { Screen } from '@/components/shell/screen';
import { useAuth } from '@/contexts/AuthContext';
import { useCanConnectBank } from '@/lib/banks/bank-sync-available';
import { confirmSignOut } from '@/lib/offline/confirm-sign-out';
import { avatarSource } from '@/lib/profile/avatar';

import type { SettingsModule } from './pages/settings-page';
import { AboutFooter } from './sections/about-footer';

/** Configuración's modules in order, each one a screen (`app/(app)/settings/<module>`). */
const MODULES: { key: SettingsModule; icon: LucideIcon }[] = [
  { key: 'banks', icon: Landmark },
  { key: 'finances', icon: PiggyBank },
  { key: 'movements', icon: Tags },
  { key: 'notifications', icon: Bell },
  { key: 'security', icon: ShieldCheck },
  { key: 'account', icon: UserRound },
  { key: 'appearance', icon: Paintbrush },
  { key: 'help', icon: CircleHelp },
];

/** Configuración: the profile card, its modules (each opens its screen), sign out, and the app's version. */
export function SettingsScreen() {
  const t = useTranslations('settings');
  const tpm = useTranslations('profileMenu');
  const tOffline = useTranslations('offline');
  const router = useRouter();
  const { user, logout } = useAuth();
  // No "Bancos" while bank sync is off for the platform.
  const canConnectBank = useCanConnectBank();
  const [signingOut, setSigningOut] = React.useState(false);
  if (!user) return null;

  return (
    <Screen title={tpm('settings')}>
      <TwView className="gap-4">
        <ProfileCard
          name={user.name}
          email={user.email}
          avatarSource={avatarSource(user.avatar)}
        />
        <TwView className="gap-2">
          {MODULES.filter(({ key }) => key !== 'banks' || canConnectBank).map(
            ({ key, icon }) => (
              <SettingRow
                key={key}
                label={t(`modules.${key}.title`)}
                description={t(`modules.${key}.description`)}
                icon={icon}
                onPress={() => router.push(`/settings/${key}` as Href)}
              />
            ),
          )}
        </TwView>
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
        <AboutFooter />
      </TwView>
    </Screen>
  );
}
