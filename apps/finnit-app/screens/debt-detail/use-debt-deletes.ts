import { Alert } from 'react-native';
import { useTranslations } from 'use-intl';

import { debtErrorMessage, deleteDebtCharge, deleteHistoricalPayment } from '@finnit/core/debts/api';
import { toast } from '@finnit/ui-native/components/ui/toaster';

import { useGql } from '@/lib/graphql/runner';
import { useLocalizer } from '@/lib/i18n/i18n-provider';

/** Asks before removing a purchase or a payment made before Finnit. */
export function useDebtDeletes(onChanged: (message: string) => void) {
  const t = useTranslations('debts.detail');
  const l = useLocalizer();
  const gql = useGql();

  function ask(title: string, description: string, run: () => Promise<unknown>, done: string) {
    Alert.alert(title, description, [
      { text: l.t('common.cancel'), style: 'cancel' },
      {
        text: t('deleteConfirm'),
        style: 'destructive',
        onPress: async () => {
          try {
            await run();
            onChanged(done);
          } catch (e) {
            toast.error(debtErrorMessage(e, l.t));
          }
        },
      },
    ]);
  }

  return {
    askDeleteCharge: (chargeId: string) =>
      ask(t('deleteChargeTitle'), t('deleteChargeDescription'), () => deleteDebtCharge(chargeId, gql), t('chargeDeleted')),
    askDeletePayment: (paymentId: string) =>
      ask(t('deletePaymentTitle'), t('deletePaymentDescription'), () => deleteHistoricalPayment(paymentId, gql), t('paymentDeleted')),
  };
}
