import { useRouter } from 'expo-router';
import { useTranslations } from 'use-intl';
import { Landmark } from 'lucide-react-native';

import { EmptyState } from '@finnit/ui-native/components/ui/empty-state';

import { useBankSyncState } from '@/lib/banks/bank-sync-available';

import { BanksSection } from '../sections/banks-section';
import { SettingsPage } from './settings-page';

/** Configuración → Bancos (with bank sync off for the platform: why not, and the way to Cuentas). */
export function BanksSettingsScreen() {
  const t = useTranslations('banks');
  const router = useRouter();
  const off = useBankSyncState() === 'off';
  return (
    <SettingsPage module="banks">
      {off ? (
        <EmptyState
          icon={Landmark}
          title={t('unavailableTitle')}
          description={t('unavailableBody')}
          action={{
            label: t('goToAccounts'),
            onPress: () => router.navigate('/accounts'),
          }}
        />
      ) : (
        <BanksSection />
      )}
    </SettingsPage>
  );
}
