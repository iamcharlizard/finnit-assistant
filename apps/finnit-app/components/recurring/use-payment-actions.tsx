import * as React from 'react';
import { useRouter } from 'expo-router';
import { useTranslations } from 'use-intl';

import { loadDebtLender } from '@finnit/core/debts/api';
import { lenderPaymentErrorKey, type LenderTarget } from '@finnit/core/debts/lender-payment';
import { answerRecurringMatch, recurringErrorMessage, runPaymentAction } from '@finnit/core/recurring/api';
import type { PaymentAction } from '@finnit/core/recurring/types';
import type { PaymentItem } from '@finnit/core/recurring/view';
import type { DayKey } from '@finnit/core/finance/dates';
import { toast } from '@finnit/ui-native/components/ui/toaster';

import { useGql } from '@/lib/graphql/runner';
import { useLocalizer } from '@/lib/i18n/i18n-provider';
import { emitTransactionsChanged } from '@/lib/transactions/events';
import { requestWidgetSync } from '@/lib/widget/sync';
import { PaymentActionSheets, type LenderSheet, type LoanPaymentRef } from './payment-action-sheets';

/**
 * What a payment's buttons do, wherever payments are listed: "Marcar
 * pagado" asks how it was paid (record the expense, link one, or only mark
 * it; a loan's has no "only mark"); "Registrar pago" on a personal loan's
 * opens "Pagar a Oscar" with its items ticked (as tapping it does,
 * `openLoan`); "Ligar gasto" picks the expense (one of another amount on a
 * personal loan opens "Pagar a Oscar" with it as the payment); skip and
 * reopen run right away (a personal loan's payment with money on it
 * reopens in "Reabrir pago", which moves its money). Render `sheets` once
 * on the screen.
 */
export function usePaymentActions({ today }: { today: DayKey }) {
  const t = useTranslations('recurring');
  const l = useLocalizer();
  const gql = useGql();
  const router = useRouter();
  const [busyKey, setBusyKey] = React.useState<string | null>(null);
  const [choosing, setChoosing] = React.useState<PaymentItem | null>(null);
  const [linking, setLinking] = React.useState<PaymentItem | null>(null);
  const [lender, setLender] = React.useState<LenderSheet | null>(null);
  const [reopening, setReopening] = React.useState<PaymentItem | null>(null);

  const changed = () => {
    requestWidgetSync();
    // A payment paid with an expense moves balances: Inicio and the history reload too.
    emitTransactionsChanged();
  };

  async function mutate(item: PaymentItem, action: 'pay' | 'skip' | 'reopen') {
    if (!item.occurrenceId) return;
    setBusyKey(item.key);
    try {
      await runPaymentAction(action, item.occurrenceId, gql);
      toast.success(t(`toasts.${action}`, { name: item.name }));
      setChoosing(null);
      changed();
    } catch (e) {
      // A personal loan's payment with money on it: its money moves elsewhere.
      if (action === 'reopen' && lenderPaymentErrorKey(e) === 'debts.lenderPayment.errors.reopenRequired') setReopening(item);
      else toast.error(recurringErrorMessage(e, l.t));
    } finally {
      setBusyKey(null);
    }
  }

  /** The lender of a personal loan's payment, or null (any other payment, or it can't be read). */
  async function lenderOf(item: LoanPaymentRef): Promise<LenderTarget | null> {
    if (!item.debtId) return null;
    setBusyKey(item.key);
    try {
      return (await loadDebtLender(item.debtId, gql))?.target ?? null;
    } catch {
      return null;
    } finally {
      setBusyKey(null);
    }
  }

  /**
   * An open payment of a personal loan opens the lender's payment sheet;
   * anything else (or when the loan can't be read) runs `otherwise`.
   */
  async function openLoan(item: LoanPaymentRef, otherwise: () => void) {
    if (!item.debtId || !item.open) return otherwise();
    const target = await lenderOf(item);
    if (target) setLender({ item, target });
    else otherwise();
  }

  /** "Registrar pago": the expense form paying it, or "Pagar a Oscar" for a personal loan's. */
  function register(item: PaymentItem) {
    setChoosing(null);
    if (!item.occurrenceId) return;
    void openLoan(item, () =>
      router.push({
        pathname: '/new-entry',
        params: { action: 'expense', pays: item.occurrenceId!, paysDue: item.day },
      }),
    );
  }

  /** The chosen expense isn't what the payment owes: "Pagar a Oscar" with it as the payment. */
  async function linkWithLender(item: PaymentItem, transactionId: string) {
    setLinking(null);
    const target = await lenderOf(item);
    if (target) setLender({ item, target, movementId: transactionId });
  }

  /** "Coincidencia por confirmar": yes, that bank charge is it (or no). */
  async function answer(item: PaymentItem, accept: boolean) {
    if (!item.match) return;
    setBusyKey(item.key);
    try {
      await answerRecurringMatch(item.match, accept, gql);
      toast.success(t(accept ? 'toasts.confirm' : 'toasts.dismiss', { name: item.name }));
      changed();
    } catch (e) {
      toast.error(recurringErrorMessage(e, l.t));
    } finally {
      setBusyKey(null);
    }
  }

  function run(item: PaymentItem, action: PaymentAction) {
    if (action === 'pay') setChoosing(item);
    else if (action === 'link') setLinking(item);
    else if (action === 'confirm' || action === 'dismiss') void answer(item, action === 'confirm');
    else void mutate(item, action);
  }

  const sheets = (
    <PaymentActionSheets
      today={today}
      busyKey={busyKey}
      choosing={choosing}
      linking={linking}
      lender={lender}
      reopening={reopening}
      onRegister={register}
      onLink={(item) => {
        setChoosing(null);
        setLinking(item);
      }}
      onMarkOnly={(item) => void mutate(item, 'pay')}
      onLinkWithLender={(item, transactionId) => void linkWithLender(item, transactionId)}
      onLinked={(item) => {
        toast.success(t('toasts.linked', { name: item.name }));
        setLinking(null);
        changed();
      }}
      onLenderSaved={(item) => {
        // The sheet already reloaded lists and the widget.
        toast.success(l.t('debts.toasts.paid', { name: item.name }));
        setLender(null);
      }}
      onReopened={(item) => {
        // The sheet already reloaded lists and the widget.
        toast.success(t('toasts.reopen', { name: item.name }));
        setReopening(null);
      }}
      onClose={() => {
        setChoosing(null);
        setLinking(null);
        setLender(null);
        setReopening(null);
      }}
    />
  );

  return { run, openLoan, busyKey, sheets };
}
