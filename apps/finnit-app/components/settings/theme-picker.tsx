import { useTranslations } from 'use-intl';
import { Palette } from 'lucide-react-native';

import { APP_THEMES } from '@finnit/core/theme/app-theme';

import { MenuRow } from '@/components/shell/menu-row';
import { APP_THEME } from '@/lib/theme/app-theme';
import { useAppearance } from '@/lib/theme/appearance';

/**
 * "Tema": the palettes (Finnit, Glass, Suave, Mono) with what each looks
 * like; the one picked is saved on this device. In Perfil and in
 * Configuración → Apariencia.
 */
export function ThemePicker() {
  const tt = useTranslations('ui.theme');
  const { theme, setPreviewTheme } = useAppearance();
  return (
    <>
      {APP_THEMES.map((option) => (
        <MenuRow
          key={option}
          icon={Palette}
          label={`${tt(`names.${option}`)}${option === APP_THEME ? ` · ${tt('siteBadge')}` : ''}`}
          hint={tt(`descriptions.${option}`)}
          selected={theme === option}
          onPress={() => setPreviewTheme(option)}
        />
      ))}
    </>
  );
}
