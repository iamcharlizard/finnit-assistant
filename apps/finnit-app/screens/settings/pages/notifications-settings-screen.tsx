import { PushNotificationsSection } from '@/components/settings/push-notifications-section';

import { SettingsPage } from './settings-page';

/** Configuración → Notificaciones. */
export function NotificationsSettingsScreen() {
  return (
    <SettingsPage module="notifications">
      <PushNotificationsSection />
    </SettingsPage>
  );
}
