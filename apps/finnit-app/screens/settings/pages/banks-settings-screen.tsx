import { BanksSection } from '../sections/banks-section';
import { SettingsPage } from './settings-page';

/** Configuración → Bancos. */
export function BanksSettingsScreen() {
  return (
    <SettingsPage module="banks">
      <BanksSection />
    </SettingsPage>
  );
}
