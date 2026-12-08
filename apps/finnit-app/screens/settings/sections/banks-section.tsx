import { useRouter } from 'expo-router';
import { useTranslations } from 'use-intl';
import { Landmark } from 'lucide-react-native';

import { SettingRow } from '@finnit/ui-native/components/settings/setting-row';
import { SettingsSection } from '@finnit/ui-native/components/settings/settings-section';

/** Bancos: the connected banks and connecting another. */
export function BanksSection() {
  const t = useTranslations('settings');
  const router = useRouter();
  return (
    <SettingsSection title={t('banks')} icon={Landmark} iconColor="var(--brand)">
      <SettingRow
        label={t('connectedBanks')}
        description={t('connectedBanksDescription')}
        icon={Landmark}
        onPress={() => router.push({ pathname: '/connect-bank', params: { from: 'banks' } })}
      />
    </SettingsSection>
  );
}
