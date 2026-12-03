'use client';

import * as React from 'react';

import { toast } from '@finnit/ui/components/ui/toaster';

import { useNewEntry } from '@/components/new-entry/new-entry-context';
import { gql } from '@/lib/graphql/client';
import { useLocalizer } from '@/lib/i18n/client';
import {
  answerRecurringMatch,
  recurringErrorMessage,
  runPaymentAction,
  type PaymentAction,
} from '@finnit/core/recurring/api';
import type { PaymentItem } from '@finnit/core/recurring/view';

/**
 * A scheduled payment's actions: "Marcar pagado" asks how it was paid
 * (`choosing`), "Ligar gasto" picks the expense (`linking`); skip, reopen
 * and answering a match run right away.
 */
export function usePaymentActions(refresh: () => void) {
  const { t } = useLocalizer();
  const openNewEntry = useNewEntry();
  const [busyKey, setBusyKey] = React.useState<string | null>(null);
  const [choosing, setChoosing] = React.useState<PaymentItem | null>(null);
  const [linking, setLinking] = React.useState<PaymentItem | null>(null);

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

  function registerExpense(item: PaymentItem) {
    setChoosing(null);
    if (!item.occurrenceId) return;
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
    markOnly: (item: PaymentItem) => void mutate(item, 'pay'),
  };
}
