import * as React from 'react';
import { useTranslations } from 'use-intl';
import { KeyRound } from 'lucide-react-native';

import { SettingRow } from '@finnit/ui-native/components/settings/setting-row';

import { PasswordSheet } from '@/components/settings/password-sheet';
import { useAuth, type AuthUser } from '@/contexts/AuthContext';

/** Contraseña: create one, or change it (the current one is asked). */
export function PasswordRow({ user }: { user: AuthUser }) {
  const ta = useTranslations('settings.account');
  const { refreshUser } = useAuth();
  const [open, setOpen] = React.useState(false);

  return (
    <>
      <SettingRow
        label={ta('password.label')}
        description={ta(user.hasPassword ? 'password.set' : 'password.none')}
        icon={KeyRound}
        onPress={() => setOpen(true)}
      />
      {open ? (
        <PasswordSheet
          email={user.email}
          hasPassword={user.hasPassword}
          onClose={() => setOpen(false)}
          onSaved={() => {
            setOpen(false);
            void refreshUser();
          }}
        />
      ) : null}
    </>
  );
}
