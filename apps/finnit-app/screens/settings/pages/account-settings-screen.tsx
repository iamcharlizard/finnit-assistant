import { useAuth } from '@/contexts/AuthContext';

import { AccountSection } from '../sections/account-section';
import { SettingsPage } from './settings-page';

/** Configuración → Cuenta. */
export function AccountSettingsScreen() {
  const { user } = useAuth();
  return (
    <SettingsPage module="account">
      {user ? <AccountSection user={user} /> : null}
    </SettingsPage>
  );
}
