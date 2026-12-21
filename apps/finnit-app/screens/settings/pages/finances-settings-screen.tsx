import { FinancesSection } from '../sections/finances-section';
import { SettingsPage } from './settings-page';

/** Configuración → Finanzas. */
export function FinancesSettingsScreen() {
  return (
    <SettingsPage module="finances">
      <FinancesSection />
    </SettingsPage>
  );
}
