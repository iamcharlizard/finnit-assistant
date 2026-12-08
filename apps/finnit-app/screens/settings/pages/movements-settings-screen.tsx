import { MovementsSection } from '../sections/movements-section';
import { SettingsPage } from './settings-page';

/** Configuración → Movimientos. */
export function MovementsSettingsScreen() {
  return (
    <SettingsPage module="movements">
      <MovementsSection />
    </SettingsPage>
  );
}
