import { GuidesSection } from '../sections/guides-section';
import { TutorialSection } from '../sections/tutorial-section';
import { SettingsPage } from './settings-page';

/** Configuración → Ayuda. */
export function HelpSettingsScreen() {
  return (
    <SettingsPage module="help">
      <GuidesSection />
      <TutorialSection />
    </SettingsPage>
  );
}
