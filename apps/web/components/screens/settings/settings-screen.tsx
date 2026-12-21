'use client';

import * as React from 'react';
import { useTranslations } from 'next-intl';
import { Landmark, LogOut, Moon, Paintbrush, Type } from 'lucide-react';

import { ProfileCard } from '@finnit/ui/components/settings/profile-card';
import { SettingRow } from '@finnit/ui/components/settings/setting-row';
import { SettingsSection } from '@finnit/ui/components/settings/settings-section';
import { Button } from '@finnit/ui/components/ui/button';

import { signOut } from '@/app/login/actions';
import { useSessionUser } from '@/components/session-provider';
import { AccountSettings } from '@/components/settings/account-settings';
import { ProfileDialog } from '@/components/settings/profile-dialog';
import { avatarSrc } from '@/lib/profile/avatar';
import { LanguageSelect } from '@/components/settings/language-select';
import { ModeSegmented } from '@/components/mode-segmented';
import { FinancesSection } from '@/components/screens/settings/components/finances-section';
import { MovementsSection } from '@/components/screens/settings/components/movements-section';
import { DevelopersSection } from '@/components/screens/settings/components/developers-section';
import { NotificationsSection } from '@/components/screens/settings/components/notifications-section';
import { SecuritySection } from '@/components/screens/settings/components/security-section';
import { SettingsLink } from '@/components/screens/settings/components/settings-link';

export function SettingsScreen() {
  const user = useSessionUser();
  const t = useTranslations('settings');
  const tu = useTranslations('ui.profile');
  const [editingProfile, setEditingProfile] = React.useState(false);
  // An admin account only runs the panel: no banks, movements, privacy PIN
  // or movement notifications; just its profile and appearance.
  const admin = user.role === 'admin';

  return (
    <div className="mx-auto flex max-w-2xl flex-col gap-4">
      <ProfileCard
        name={user.name}
        email={user.email}
        avatarSrc={avatarSrc(user.avatar)}
        onEditClick={() => setEditingProfile(true)}
        isPremium
        isVerified
        editLabel={tu('edit')}
        premiumLabel={tu('premium')}
        verifiedLabel={tu('verified')}
        avatarLabel={(name) => tu('avatar', { name })}
      />

      {admin ? null : (
        <>
          <SettingsSection
            title={t('banks')}
            icon={Landmark}
            iconColor="var(--brand)"
          >
            <SettingsLink
              href="/settings/banks"
              label={t('connectedBanks')}
              description={t('connectedBanksDescription')}
              icon={Landmark}
            />
          </SettingsSection>
          <FinancesSection />
          <MovementsSection />
          <SecuritySection />
        </>
      )}

      <SettingsSection
        title={t('appearance')}
        icon={Paintbrush}
        iconColor="var(--highlight)"
      >
        <LanguageSelect />
        <SettingRow label={t('colorMode')} icon={Moon} controlId="color-mode">
          <ModeSegmented id="color-mode" />
        </SettingRow>
        <SettingRow label={t('font')} icon={Type}>
          <span className="text-[13px] font-medium text-highlight">Ubuntu</span>
        </SettingRow>
      </SettingsSection>

      {admin ? null : <NotificationsSection />}

      <DevelopersSection />

      <AccountSettings />

      <form action={signOut} className="mt-4 flex flex-col">
        <Button
          type="submit"
          variant="destructive"
          size="lg"
          className="rounded-[20px] text-base font-bold"
        >
          <LogOut className="size-5" /> {t('signOut')}
        </Button>
      </form>

      <p className="text-center text-[10px] uppercase tracking-[0.2em] text-on-surface-variant">
        {t('version')}
      </p>
      {editingProfile ? (
        <ProfileDialog onClose={() => setEditingProfile(false)} />
      ) : null}
    </div>
  );
}
