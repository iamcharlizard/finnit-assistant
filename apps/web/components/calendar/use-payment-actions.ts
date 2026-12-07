'use client';

import * as React from 'react';

import { toast } from '@finnit/ui/components/ui/toaster';

import { useLenderDialogs } from '@/components/debts/lender-dialogs/lender-dialogs-provider';
import type { LenderPreselect } from '@/components/debts/lender-payment-dialog/use-lender-payment';
import { needsLenderReopen } from '@/lib/debts/lender-movement';
import { useNewEntry } from '@/components/new-entry/new-entry-context';
import { gql } from '@/lib/graphql/client';
import { useLocalizer } from '@/lib/i18n/client';
import {
  answerRecurringMatch,
  recurringErrorMessage,
  runPaymentAction,
  type PaymentAction,
} from '@finnit/core/recurring/api';
import { debtErrorMessage, loadDebtLender } from '@finnit/core/debts/api';
import type { LenderTarget } from '@finnit/core/debts/lender-payment';
import type { PaymentItem } from '@finnit/core/recurring/view';

/** A personal loan's payment being paid to its lender ("Pagar a Oscar"). */
export interface LenderPaying {
  target: LenderTarget;
  lenderName: string;
  preselect: LenderPreselect;
  name: string;
}

/**
 * A scheduled payment's actions: "Marcar pagado" asks how it was paid
 * (`choosing`), "Ligar gasto" picks the expense (`linking`); skip, reopen
 * and answering a match run right away. Reopening a personal loan's
 * payment opens "Reabrir pago" (its money moves to another payment).
 */
export function usePaymentActions(refresh: () => void) {
  const { t } = useLocalizer();
  const openNewEntry = useNewEntry();
  const lender = useLenderDialogs();
  const [busyKey, setBusyKey] = React.useState<string | null>(null);
  const [choosing, setChoosing] = React.useState<PaymentItem | null>(null);
  const [linking, setLinking] = React.useState<PaymentItem | null>(null);
  const [lenderPaying, setLenderPaying] = React.useState<LenderPaying | null>(
    null,
  );

  function onPaymentAction(item: PaymentItem, action: PaymentAction) {
    if (action === 'pay') setChoosing(item);
    else if (action === 'link') setLinking(item);
    else if (action === 'confirm' || action === 'dismiss') {
      void answer(item, action === 'confirm');
    } else void mutate(item, action);
  }

  /** "Coincidencia por confirmar": yes, that bank charge is it (or no). */
  async function answer(item: PaymentItem, accept: boolean) {
    if (!item.match) return;
    setBusyKey(item.key);
    try {
      await answerRecurringMatch(item.match, accept, gql);
      toast.success(
        t(accept ? 'recurring.toasts.confirm' : 'recurring.toasts.dismiss', {
          name: item.name,
        }),
      );
      refresh();
    } catch (error) {
      toast.error(recurringErrorMessage(error, t));
    } finally {
      setBusyKey(null);
    }
  }

  async function registerExpense(item: PaymentItem) {
    setChoosing(null);
    if (!item.occurrenceId) return;
    // A personal loan is paid to its lender, with this payment ticked.
    if (item.debtId) {
      setBusyKey(item.key);
      try {
        const lender = await loadDebtLender(item.debtId, gql);
        if (lender) {
          setLenderPaying({
            ...lender,
            name: item.name,
            preselect: {
              debtId: item.debtId,
              dueDate: item.day,
              occurrenceId: item.occurrenceId,
            },
          });
          return;
        }
      } catch (error) {
        toast.error(debtErrorMessage(error, t));
        return;
      } finally {
        setBusyKey(null);
      }
    }
    openNewEntry('expense', {
      pays: { occurrenceId: item.occurrenceId, due: item.day },
    });
  }

  async function mutate(item: PaymentItem, action: 'pay' | 'skip' | 'reopen') {
    if (!item.occurrenceId) return;
    setBusyKey(item.key);
    try {
      await runPaymentAction(action, item.occurrenceId, gql);
      toast.success(t(`recurring.toasts.${action}`, { name: item.name }));
      setChoosing(null);
      refresh();
    } catch (error) {
      if (action === 'reopen' && needsLenderReopen(error)) {
        lender.reopen(item.occurrenceId, {
          onSaved: () => {
            toast.success(t('recurring.toasts.reopen', { name: item.name }));
            refresh();
          },
        });
        return;
      }
      toast.error(recurringErrorMessage(error, t));
    } finally {
      setBusyKey(null);
    }
  }

  return {
    busyKey,
    choosing,
    setChoosing,
    linking,
    setLinking,
    onPaymentAction,
    registerExpense,
    lenderPaying,
    setLenderPaying,
    /** "Ligar gasto" with another amount on a personal loan: "Pagar a …" with it. */
    splitLinked: (item: PaymentItem, transactionId: string) => {
      if (!item.debtId || !item.occurrenceId) return;
      lender.payWithMovement({
        debtId: item.debtId,
        dueDate: item.day,
        occurrenceId: item.occurrenceId,
        transactionId,
        onSaved: () => {
          toast.success(t('recurring.toasts.linked', { name: item.name }));
          refresh();
        },
      });
    },
    markOnly: (item: PaymentItem) => void mutate(item, 'pay'),
  };
}
