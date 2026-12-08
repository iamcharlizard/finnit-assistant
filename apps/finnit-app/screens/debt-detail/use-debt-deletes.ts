import { Alert } from 'react-native';
import { useRouter } from 'expo-router';
import { useTranslations } from 'use-intl';

import { debtErrorMessage, deleteDebt, deleteDebtCharge, deleteHistoricalPayment } from '@finnit/core/debts/api';
import { toast } from '@finnit/ui-native/components/ui/toaster';

import { useGql } from '@/lib/graphql/runner';
import { useLocalizer } from '@/lib/i18n/i18n-provider';
import { emitTransactionsChanged } from '@/lib/transactions/events';
import { requestWidgetSync } from '@/lib/widget/sync';

/** Asks before removing the debt, a purchase or a payment made before Finnit. */
export function useDebtDeletes(onChanged: (message: string) => void) {
  const t = useTranslations('debts.detail');
  const l = useLocalizer();
  const gql = useGql();
  const router = useRouter();

  function ask(title: string, description: string, run: () => Promise<unknown>, done: string, confirmLabel = t('deleteConfirm')) {
    Alert.alert(title, description, [
      { text: l.t('common.cancel'), style: 'cancel' },
      {
        text: confirmLabel,
        style: 'destructive',
        onPress: async () => {
          try {
            await run();
            if (done) onChanged(done);
          } catch (e) {
            toast.error(debtErrorMessage(e, l.t));
          }
        },
      },
    ]);
  }

  /** The whole debt: back to Deudas, then the lists and the widget reload. */
  function askDeleteDebt(debtId: string, name: string) {
    ask(
      l.t('debts.delete.title', { name }),
      l.t('debts.delete.description'),
      async () => {
        await deleteDebt(debtId, gql);
        if (router.canGoBack()) router.back();
        else router.replace('/planning/debts');
        toast.success(l.t('debts.toasts.deleted', { name }));
        emitTransactionsChanged(null);
        requestWidgetSync();
      },
      '',
      l.t('debts.delete.confirm'),
    );
  }

  return {
    askDeleteDebt,
    askDeleteCharge: (chargeId: string) =>
      ask(t('deleteChargeTitle'), t('deleteChargeDescription'), () => deleteDebtCharge(chargeId, gql), t('chargeDeleted')),
    askDeletePayment: (paymentId: string) =>
      ask(t('deletePaymentTitle'), t('deletePaymentDescription'), () => deleteHistoricalPayment(paymentId, gql), t('paymentDeleted')),
  };
}
