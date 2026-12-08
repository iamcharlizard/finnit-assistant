import { ActivityIndicator } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useQuery } from 'urql';
import { useTranslations } from 'use-intl';
import { CloudOff } from 'lucide-react-native';

import { NEW_DEBT_FORM_QUERY, type NewDebtFormResult } from '@finnit/core/debts/request';
import { EmptyState } from '@finnit/ui-native/components/ui/empty-state';

import { FormSheetScreen } from '@/components/shell/form-sheet';

import { NewDebtForm, type NewDebtParams } from './components/new-debt-form';

/**
 * "Nueva deuda" (the web's NewDebtDialog): a loan by type, a purchase on a
 * credit card in monthly installments, or any other debt. Opened from an
 * expense ("Crear compra a meses con este gasto") it comes filled with
 * it: `?kind=card_installments&account=&amount=&date=&name=&tx=`.
 */
export function NewDebtScreen() {
  const t = useTranslations();
  const router = useRouter();
  const params = useLocalSearchParams<NewDebtParams>();
  const [{ data, error, fetching }, reexecute] = useQuery<NewDebtFormResult>({
    query: NEW_DEBT_FORM_QUERY,
    requestPolicy: 'cache-and-network',
  });
  // The form starts once the accounts are here: the card's cut-offs give
  // the installments already billed.
  if (data) return <NewDebtForm data={data} params={params} />;
  if (error && !fetching) {
    // The form's data didn't load: the screens' load error, with a retry.
    return (
      <FormSheetScreen title={t('debts.newTitle')} back={{ kind: 'close', label: t('common.close'), onPress: () => router.back() }}>
        <EmptyState
          icon={CloudOff}
          title={t('errors.loadFailedTitle')}
          description={t('errors.loadFailedDescription')}
          action={{ label: t('common.retry'), onPress: () => reexecute({ requestPolicy: 'network-only' }) }}
        />
      </FormSheetScreen>
    );
  }
  return <ActivityIndicator style={{ marginTop: 48 }} />;
}
