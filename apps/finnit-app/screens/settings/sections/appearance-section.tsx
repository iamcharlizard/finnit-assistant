import { useTranslations } from 'use-intl';
import { Languages, Moon, Paintbrush, Type } from 'lucide-react-native';

import { LOCALES, type Locale } from '@finnit/core/i18n/locales';
import { TwView } from '@finnit/ui-native/lib/tw';
import { SettingRow } from '@finnit/ui-native/components/settings/setting-row';
import { SettingsSection } from '@finnit/ui-native/components/settings/settings-section';
import { Icon } from '@finnit/ui-native/components/ui/icon';
import { Segmented } from '@finnit/ui-native/components/ui/segmented';
import { Text } from '@finnit/ui-native/components/ui/text';
import { toast } from '@finnit/ui-native/components/ui/toaster';

import { useAuth } from '@/contexts/AuthContext';
import { useLocale } from '@/lib/i18n/i18n-provider';
import { useAppearance, type AppearancePreference } from '@/lib/theme/appearance';

/** Apariencia: language, Claro/Oscuro/Sistema and the font. */
export function AppearanceSection() {
  const t = useTranslations('settings');
  const tm = useTranslations('ui.mode');
  const tpm = useTranslations('profileMenu');
  const { saveLocale } = useAuth();
  const { locale } = useLocale();
  const { appearance, setAppearance } = useAppearance();

  async function changeLanguage(next: Locale) {
    if (next === locale) return;
    try {
      await saveLocale(next);
    } catch {
      toast.error(t('languageError'));
    }
  }

  return (
    <SettingsSection title={t('appearance')} icon={Paintbrush} iconColor="var(--highlight)">
      <SettingRow label={t('language')} icon={Languages}>
        <Segmented
          accessibilityLabel={t('language')}
          className="w-40"
          options={LOCALES.map((value) => ({ value, label: t(`languages.${value}`) }))}
          value={locale}
          onValueChange={(next) => void changeLanguage(next)}
        />
      </SettingRow>
      <TwView className="gap-2 rounded-xl bg-track px-3 py-3">
        <TwView className="flex-row items-center gap-3">
          <Icon icon={Moon} size={20} color="--on-surface-variant" />
          <Text className="text-base text-on-surface-variant">{t('colorMode')}</Text>
        </TwView>
        <Segmented
          accessibilityLabel={t('colorMode')}
          options={(['light', 'dark', 'system'] as AppearancePreference[]).map((value) => ({
            value,
            label: value === 'system' ? tpm('systemMode') : tm(value),
          }))}
          value={appearance}
          onValueChange={setAppearance}
        />
      </TwView>
      <SettingRow label={t('font')} icon={Type}>
        <Text weight="medium" className="text-[13px] text-highlight">
          Ubuntu
        </Text>
      </SettingRow>
    </SettingsSection>
  );
}
