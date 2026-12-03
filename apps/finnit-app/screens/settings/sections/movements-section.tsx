import { useRouter } from 'expo-router';
import { useTranslations } from 'use-intl';
import { ArrowLeftRight, Landmark, RefreshCw, Shapes, Tags, Text as TextIcon } from 'lucide-react-native';

import { SettingRow } from '@finnit/ui-native/components/settings/setting-row';
import { SettingsSection } from '@finnit/ui-native/components/settings/settings-section';
import { Switch } from '@finnit/ui-native/components/ui/switch';

import { useDisplayPreferences } from '@/lib/preferences/display-preferences';

/** Bancos, and Movimientos: categories, automatic names, "Por clasificar" and how movements show. */
export function MovementsSection() {
  const t = useTranslations('settings');
  const router = useRouter();
  const display = useDisplayPreferences();

  return (
    <>
      <SettingsSection title={t('banks')} icon={Landmark} iconColor="var(--brand)">
        <SettingRow
          label={t('connectedBanks')}
          description={t('connectedBanksDescription')}
          icon={Landmark}
          onPress={() => router.push('/connect-bank')}
        />
      </SettingsSection>

      <SettingsSection title={t('movements')} icon={Tags} iconColor="var(--highlight)">
        <SettingRow
          label={t('categories')}
          description={t('categoriesDescription')}
          icon={Shapes}
          onPress={() => router.push('/settings/categories')}
        />
        <SettingRow
          label={t('aliases')}
          description={t('aliasesDescription')}
          icon={TextIcon}
          onPress={() => router.push('/settings/aliases')}
        />
        <SettingRow
          label={t('categorize')}
          description={t('categorizeDescription')}
          icon={Tags}
          onPress={() => router.navigate({ pathname: '/history', params: { review: '1' } })}
        />
        <SettingRow label={t('compactTransfers')} description={t('compactTransfersDescription')} icon={ArrowLeftRight}>
          <Switch
            checked={display.compactTransfers}
            onCheckedChange={display.setCompactTransfers}
            accessibilityLabel={t('compactTransfers')}
          />
        </SettingRow>
        <SettingRow label={t('showSyncMode')} description={t('showSyncModeDescription')} icon={RefreshCw}>
          <Switch
            checked={display.showSyncMode}
            onCheckedChange={display.setShowSyncMode}
            accessibilityLabel={t('showSyncMode')}
          />
        </SettingRow>
      </SettingsSection>
    </>
  );
}
