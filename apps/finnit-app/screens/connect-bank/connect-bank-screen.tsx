import { KeyboardAvoidingView, Platform } from 'react-native';
import { useRouter } from 'expo-router';
import { useQuery } from 'urql';
import { useTranslations } from 'use-intl';
import { Unplug } from 'lucide-react-native';

import { Button } from '@finnit/ui-native/components/ui/button';
import { Card } from '@finnit/ui-native/components/ui/card';

import { Screen } from '@/components/shell/screen';
import { BANK_SYNC_AVAILABLE_QUERY, type BankSyncAvailableResult } from '@/lib/graphql/queries/bank-connect';
import { ConnectSteps } from './components/connect-steps';
import { StepResult } from './components/step-result';
import { useConnectOrigin } from './use-connect-origin';

/**
 * "Conectar banco": the shared BankConnectFlow's steps on a card (consent →
 * bank → login → second factors → accounts to import). Opened from Cuentas,
 * Configuración → Bancos, empty states and `/settings/banks/connect` links.
 */
export function ConnectBankScreen() {
  const t = useTranslations();
  const router = useRouter();
  const origin = useConnectOrigin();
  // Admins can switch bank connections off; a link may still lead here.
  const [{ data, fetching }] = useQuery<BankSyncAvailableResult>({
    query: BANK_SYNC_AVAILABLE_QUERY,
    requestPolicy: 'network-only',
  });
  const unavailable = data?.bankSyncAvailable === false;

  function leave() {
    if (router.canGoBack()) router.back();
    else router.replace(origin === 'banks' ? '/settings' : '/accounts');
  }

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <Screen title={t('banks.connect')} back withBottomNav={false} loading={fetching && !data}>
        <Card className="p-5">
          {unavailable ? (
            <StepResult
              icon={Unplug}
              tone="muted"
              title={t('bankConnect.app.unavailableTitle')}
              body={t('bankConnect.app.unavailable')}
            >
              <Button variant="outline" label={t('common.close')} onPress={leave} />
            </StepResult>
          ) : (
            <ConnectSteps origin={origin} onLeave={leave} />
          )}
        </Card>
      </Screen>
    </KeyboardAvoidingView>
  );
}
