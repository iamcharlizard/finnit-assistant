import * as React from 'react';
import { useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTranslations } from 'use-intl';
import { LogOut, Monitor, Moon, Settings, Sun, type LucideIcon } from 'lucide-react-native';

import { TwView } from '@finnit/ui-native/lib/tw';
import { Avatar } from '@finnit/ui-native/components/ui/avatar';
import { Separator } from '@finnit/ui-native/components/ui/separator';
import { Text } from '@finnit/ui-native/components/ui/text';

import { SyncStatusButton } from '@/components/offline/sync-status-button';
import { ThemePicker } from '@/components/settings/theme-picker';
import { ProfileHelpRows } from '@/components/shell/profile-help-rows';
import { MenuRow as Row } from '@/components/shell/menu-row';
import { useAuth } from '@/contexts/AuthContext';
import { avatarSource } from '@/lib/profile/avatar';
import { useAppearance, type AppearancePreference } from '@/lib/theme/appearance';
import { confirmSignOut } from '@/lib/offline/confirm-sign-out';

const MODES: { value: AppearancePreference; icon: LucideIcon }[] = [
  { value: 'light', icon: Sun },
  { value: 'dark', icon: Moon },
  { value: 'system', icon: Monitor },
];

/**
 * The profile menu (the web's avatar dropdown): who's signed in with the
 * sync status, light / dark / system, the palette (saved on this device),
 * help (the tour, "Configurar mi cuenta"), Settings and sign out.
 */
export default function ProfileSheet() {
  const t = useTranslations('profileMenu');
  const tm = useTranslations('ui.mode');
  const tt = useTranslations('ui.theme');
  const tOffline = useTranslations('offline');
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { user, logout } = useAuth();
  const { appearance, setAppearance } = useAppearance();
  const [signingOut, setSigningOut] = React.useState(false);
  if (!user) return null;

  return (
    <TwView className="bg-popover px-7 pt-9" style={{ paddingBottom: Math.max(32, insets.bottom) }}>
      <TwView className="mb-3 flex-row items-center gap-3 px-3">
        <Avatar name={user.name} source={avatarSource(user.avatar)} size={44} />
        <TwView className="min-w-0 flex-1">
          <Text weight="bold" numberOfLines={1} className="text-base">
            {user.name}
          </Text>
          <Text numberOfLines={1} className="text-sm text-on-surface-variant">
            {user.email}
          </Text>
        </TwView>
        {/* The sync status (and its sheet) next to who's signed in. */}
        <SyncStatusButton />
      </TwView>
      <Separator className="mb-2" />

      <Text weight="medium" className="px-3 pb-1 text-label-sm uppercase tracking-widest text-on-surface-variant">
        {tm('label')}
      </Text>
      {MODES.map(({ value, icon }) => (
        <Row
          key={value}
          icon={icon}
          label={value === 'system' ? t('systemMode') : tm(value)}
          selected={appearance === value}
          onPress={() => setAppearance(value)}
        />
      ))}

      <Separator className="my-2" />
      <Text weight="medium" className="px-3 pb-1 text-label-sm uppercase tracking-widest text-on-surface-variant">
        {tt('previewLabel')}
      </Text>
      <ThemePicker />

      <Separator className="my-2" />
      <ProfileHelpRows />

      <Separator className="my-2" />
      <Row
        icon={Settings}
        label={t('settings')}
        onPress={() => {
          router.back();
          router.navigate('/settings');
        }}
      />
      <Row
        icon={LogOut}
        tone="danger"
        label={signingOut ? t('signingOut') : t('signOut')}
        onPress={async () => {
          if (signingOut) return;
          // Changes or files the server doesn't have yet: sync, keep or delete them first.
          if (!(await confirmSignOut(tOffline))) return;
          setSigningOut(true);
          router.dismissAll();
          await logout();
        }}
      />
    </TwView>
  );
}
