'use client';

import * as React from 'react';
import { useTranslations } from 'next-intl';

import { toast } from '@finnit/ui/components/ui/toaster';

import type { ConfirmRequest } from '@/components/admin/confirm-dialog';
import {
  recurringErrorMessage,
  runPaymentAction,
} from '@finnit/core/recurring/api';
import { linkErrorMessage } from '@finnit/core/transaction-detail/link-errors';
import {
  transactionErrorMessage,
  updateTransaction,
} from '@finnit/core/transaction-detail/api';
import { recalculateBankDifference } from '@finnit/core/transaction-detail/bank-difference';
import { UNDO_TRANSFER_CONVERSION_MUTATION } from '@finnit/core/transfers/convert';
import { gql } from '@/lib/graphql/client';
import { useLocalizer } from '@/lib/i18n/client';
import { useDetailHost } from '../detail-host';

/** The detail's actions that run right away (some after a confirmation). */
export function useDetailCommands(transactionId: string) {
  const host = useDetailHost();
  const { t } = useLocalizer();
  const tt = useTranslations('transaction');
  const tx = useTranslations('transfers');
  const [confirm, setConfirm] = React.useState<ConfirmRequest | null>(null);
  const [applying, setApplying] = React.useState(false);

  /** Runs one change, then tells the user and reloads (or says why not). */
  function run(
    change: Promise<unknown>,
    done: string,
    errorText: (error: unknown) => string = (error) =>
      transactionErrorMessage(error, t),
  ) {
    setApplying(true);
    change
      .then(() => {
        toast.success(done);
        host.refresh();
      })
      .catch((error: unknown) => {
        toast.error(errorText(error));
      })
      .finally(() => setApplying(false));
  }

  /** "Marcar como aplicado": the bank already applied it. */
  function markApplied() {
    run(
      updateTransaction(transactionId, { inProcess: false }, gql),
      tt('markedApplied'),
    );
  }

  /** "Deshacer transferencia": back to expense and income. */
  function askUndo(transferId: string) {
    setConfirm({
      title: tx('undo.title'),
      description: tx('undo.description'),
      confirmLabel: tx('undo.confirm'),
      onConfirm: () => {
        setConfirm(null);
        run(
          gql(UNDO_TRANSFER_CONVERSION_MUTATION, { transferId }),
          tx('undo.done'),
        );
      },
    });
  }

  /** "Desligar del gasto recurrente": its payment is pending again. */
  function askUnlinkRecurring(occurrenceId: string) {
    setConfirm({
      title: tt('unlinkRecurring.title'),
      description: tt('unlinkRecurring.description'),
      confirmLabel: tt('unlinkRecurring.confirm'),
      onConfirm: () => {
        setConfirm(null);
        run(
          runPaymentAction('reopen', occurrenceId, gql),
          tt('unlinkRecurring.done'),
          (error) => linkErrorMessage(error, t, recurringErrorMessage),
        );
      },
    });
  }

  function recalculate(accountId: string) {
    setApplying(true);
    recalculateBankDifference(accountId, gql)
      .then((linked) => {
        if (linked) toast.success(tt('bankDifference.done'));
        else toast.error(tt('bankDifference.notLinked'));
        // It may be gone (the balances match now): back to the list, which
        // shows the new figure or none.
        host.close({ deleted: true });
      })
      .catch((error: unknown) => {
        toast.error(transactionErrorMessage(error, t));
      })
      .finally(() => setApplying(false));
  }

  return {
    confirm,
    closeConfirm: () => setConfirm(null),
    applying,
    markApplied,
    askUndo,
    askUnlinkRecurring,
    recalculate,
  };
}

export type DetailCommands = ReturnType<typeof useDetailCommands>;
