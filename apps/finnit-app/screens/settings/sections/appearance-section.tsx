import { useTranslations } from 'use-intl';
import {
  BellRing,
  Languages,
  Moon,
  Paintbrush,
  Palette,
} from 'lucide-react-native';

import { LOCALES, type Locale } from '@finnit/core/i18n/locales';
import { TwView } from '@finnit/ui-native/lib/tw';
import { SettingRow } from '@finnit/ui-native/components/settings/setting-row';
import { SettingsSection } from '@finnit/ui-native/components/settings/settings-section';
import { Icon } from '@finnit/ui-native/components/ui/icon';
import { Segmented } from '@finnit/ui-native/components/ui/segmented';
import { Text } from '@finnit/ui-native/components/ui/text';
import { toast } from '@finnit/ui-native/components/ui/toaster';

import { ThemePicker } from '@/components/settings/theme-picker';
import { useAuth } from '@/contexts/AuthContext';
import { toastError } from '@/lib/feedback/toasts';
import { useLocale, useLocalizer } from '@/lib/i18n/i18n-provider';
import { useToastPosition } from '@/lib/preferences/toast-position';
import {
  useAppearance,
  type AppearancePreference,
} from '@/lib/theme/appearance';

/** Apariencia: language, Claro/Oscuro/Sistema, the palette ("Tema", also in Perfil) and where notices appear. */
export function AppearanceSection() {
  const t = useTranslations('settings');
  const tm = useTranslations('ui.mode');
  const tpm = useTranslations('profileMenu');
  const { saveLocale } = useAuth();
  const { locale } = useLocale();
  const l = useLocalizer();
  const { appearance, setAppearance } = useAppearance();
  const [toastPosition, setToastPosition] = useToastPosition();

  async function changeLanguage(next: Locale) {
    if (next === locale) return;
    try {
      await saveLocale(next);
    } catch (error) {
      toastError(t('toasts.languageFailed'), error, l.t);
    }
  }

  return (
    <SettingsSection
      title={t('appearance')}
      icon={Paintbrush}
      iconColor="var(--highlight)"
    >
      <SettingRow label={t('language')} icon={Languages}>
        <Segmented
          accessibilityLabel={t('language')}
          className="w-40"
          options={LOCALES.map((value) => ({
            value,
            label: t(`languages.${value}`),
          }))}
          value={locale}
          onValueChange={(next) => void changeLanguage(next)}
        />
      </SettingRow>
      <TwView className="gap-2 rounded-xl bg-track px-3 py-3">
        <TwView className="flex-row items-center gap-3">
          <Icon icon={Moon} size={20} color="--on-surface-variant" />
          <Text className="text-base text-on-surface-variant">
            {t('colorMode')}
          </Text>
        </TwView>
        <Segmented
          accessibilityLabel={t('colorMode')}
          options={(['light', 'dark', 'system'] as AppearancePreference[]).map(
            (value) => ({
              value,
              label: value === 'system' ? tpm('systemMode') : tm(value),
            }),
          )}
          value={appearance}
          onValueChange={setAppearance}
        />
      </TwView>
      <TwView className="gap-1 rounded-xl bg-track px-3 py-3">
        <TwView className="flex-row items-center gap-3 pb-1">
          <Icon icon={Palette} size={20} color="--on-surface-variant" />
          <Text className="text-base text-on-surface-variant">
            {t('theme')}
          </Text>
        </TwView>
        <ThemePicker />
      </TwView>
      <TwView className="gap-2 rounded-xl bg-track px-3 py-3">
        <TwView className="flex-row items-center gap-3">
          <Icon icon={BellRing} size={20} color="--on-surface-variant" />
          <Text className="text-base text-on-surface-variant">
            {t('toastPosition')}
          </Text>
        </TwView>
        <Segmented
          accessibilityLabel={t('toastPosition')}
          options={(['top', 'bottom'] as const).map((value) => ({
            value,
            label: t(`toastPositions.${value}`),
          }))}
          value={toastPosition}
          onValueChange={(next) => {
            setToastPosition(next);
            toast.info(
              t(
                next === 'top' ? 'toasts.positionTop' : 'toasts.positionBottom',
              ),
            );
          }}
        />
      </TwView>
    </SettingsSection>
  );
}
