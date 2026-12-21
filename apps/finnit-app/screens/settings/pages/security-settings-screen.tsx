import { useAuth } from '@/contexts/AuthContext';

import { SecuritySection } from '../sections/security-section';
import { SettingsPage } from './settings-page';

/** Configuración → Seguridad. */
export function SecuritySettingsScreen() {
  const { user } = useAuth();
  return (
    <SettingsPage module="security">
      {user ? <SecuritySection user={user} /> : null}
    </SettingsPage>
  );
}
