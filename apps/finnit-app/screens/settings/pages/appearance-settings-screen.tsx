import { AppearanceSection } from '../sections/appearance-section';
import { SettingsPage } from './settings-page';

/** Configuración → Apariencia. */
export function AppearanceSettingsScreen() {
  return (
    <SettingsPage module="appearance">
      <AppearanceSection />
    </SettingsPage>
  );
}
