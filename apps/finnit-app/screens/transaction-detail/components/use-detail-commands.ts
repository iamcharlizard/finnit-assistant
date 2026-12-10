import * as React from 'react';
import { Alert } from 'react-native';
import { useRouter } from 'expo-router';
import { useTranslations } from 'use-intl';

import {
  deleteTransaction,
  deleteTransfer,
  transactionErrorMessage,
  updateTransaction,
} from '@finnit/core/transaction-detail/api';
import { recalculateBankDifference } from '@finnit/core/transaction-detail/bank-difference';
import {
  cancelTransaction,
  cancellationNote,
  loadCancellationCheck,
  restoreTransaction,
} from '@finnit/core/transaction-detail/cancellation';
import type { TransactionDetailView } from '@finnit/core/transaction-detail/view';
import { recurringErrorMessage, runPaymentAction } from '@finnit/core/recurring/api';
import { linkErrorMessage } from '@finnit/core/transaction-detail/link-errors';
import { UNDO_TRANSFER_CONVERSION_MUTATION } from '@finnit/core/transfers/convert';
import { toast } from '@finnit/ui-native/components/ui/toaster';

import { toastError, toastSaved } from '@/lib/feedback/toasts';
import { useGql } from '@/lib/graphql/runner';
import { useLocalizer } from '@/lib/i18n/i18n-provider';
import { emitTransactionsChanged } from '@/lib/transactions/events';

/**
 * What a movement's detail does without a sheet: the confirmations
 * (cancel, delete, undo a transfer, unlink a payment) and the one-tap
 * changes, with the busy flag they share.
 */
export function useDetailCommands({
  id,
  view,
  changed,
}: {
  /** The route's movement id (the lists hear about it). */
  id: string;
  view: TransactionDetailView | undefined;
  /** Reload the detail and tell the lists. */
  changed: () => void;
}) {
  const t = useTranslations('transaction');
  const tx = useTranslations('transfers');
  const th = useTranslations('history');
  const tc = useTranslations('common');
  const l = useLocalizer();
  const gql = useGql();
  const router = useRouter();
  const [busy, setBusy] = React.useState(false);

  /** Runs `action`; `failed` is what the error toast says didn't work. */
  function run(
    action: () => Promise<unknown>,
    done: string,
    failed: string,
    describe: (e: unknown, t: typeof l.t) => string = transactionErrorMessage,
  ) {
    setBusy(true);
    action()
      .then(() => {
        toastSaved(done, l.t);
        changed();
      })
      .catch((e: unknown) => toastError(failed, e, l.t, describe))
      .finally(() => setBusy(false));
  }

  /** Runs `action`, then closes the detail (the movement may be gone). */
  function runAndClose(
    action: () => Promise<unknown>,
    done: string,
    failed: string,
    changedId: string | null,
  ) {
    setBusy(true);
    action()
      .then(() => {
        toastSaved(done, l.t);
        emitTransactionsChanged(changedId);
        router.back();
      })
      .catch((e: unknown) => {
        toastError(failed, e, l.t, transactionErrorMessage);
        setBusy(false);
      });
  }

  /** "Recalcular con el saldo del banco": it may go (the balances match now). */
  function recalculate(accountId: string) {
    setBusy(true);
    recalculateBankDifference(accountId, gql)
      .then((linked) => {
        if (linked) toastSaved(t('bankDifference.done'), l.t);
        else toast.warning(t('bankDifference.notLinked'));
        emitTransactionsChanged(id);
        router.back();
      })
      .catch((e: unknown) => toastError(t('toasts.recalculateFailed'), e, l.t, transactionErrorMessage))
      .finally(() => setBusy(false));
  }

  /** The statement's word on it, or the reminder to check it. */
  async function statementNote(movementId: string): Promise<string> {
    setBusy(true);
    const check = await loadCancellationCheck(movementId, gql);
    setBusy(false);
    return cancellationNote(check, l);
  }

  const cancelIt = (movementId: string) =>
    run(() => cancelTransaction(movementId, gql), t('cancel.done'), t('toasts.cancelFailed'));

  async function askCancel() {
    if (!view) return;
    const movementId = view.id;
    const note = await statementNote(movementId);
    Alert.alert(
      t('cancel.title'),
      [t('cancel.description'), note].join('\n\n'),
      [
        { text: tc('cancel'), style: 'cancel' },
        { text: t('cancel.confirm'), onPress: () => cancelIt(movementId) },
      ],
    );
  }

  async function askDelete() {
    if (!view) return;
    // On a card, deleting also offers marking it cancelled (with what its
    // statement shows).
    const note = view.canCancel ? await statementNote(view.id) : null;
    const description = [
      t('deleteDescription', { account: view.accountLabel }),
      ...view.deleteNotes,
      ...(note ? [t('cancel.deleteSuggestion'), note] : []),
    ].join('\n\n');
    Alert.alert(t('deleteTitle'), description, [
      { text: tc('cancel'), style: 'cancel' },
      ...(view.canCancel
        ? [{ text: t('cancel.action'), onPress: () => cancelIt(view.id) }]
        : []),
      {
        text: t('delete'),
        style: 'destructive',
        onPress: () =>
          runAndClose(
            () => deleteTransaction(view.id, gql),
            t('toasts.deleted'),
            t('toasts.deleteFailed'),
            id,
          ),
      },
    ]);
  }

  /** The whole transfer: the sides made for it go, bank ones stay as expense or income. */
  function askDeleteTransfer(transferId: string) {
    Alert.alert(th('deleteTransferTitle'), th('deleteTransferDescription'), [
      { text: tc('cancel'), style: 'cancel' },
      {
        text: th('deleteTransfer'),
        style: 'destructive',
        onPress: () =>
          runAndClose(
            () => deleteTransfer(transferId, gql),
            th('transferDeleted'),
            t('toasts.deleteTransferFailed'),
            null,
          ),
      },
    ]);
  }

  function askUndo(transferId: string) {
    Alert.alert(tx('undo.title'), tx('undo.description'), [
      { text: tc('cancel'), style: 'cancel' },
      {
        text: tx('undo.confirm'),
        onPress: () =>
          run(
            () => gql(UNDO_TRANSFER_CONVERSION_MUTATION, { transferId }),
            tx('undo.done'),
            t('toasts.undoTransferFailed'),
          ),
      },
    ]);
  }

  function askUnlinkRecurring(occurrenceId: string) {
    Alert.alert(t('unlinkRecurring.title'), t('unlinkRecurring.description'), [
      { text: tc('cancel'), style: 'cancel' },
      {
        text: t('unlinkRecurring.confirm'),
        onPress: () =>
          run(
            () => runPaymentAction('reopen', occurrenceId, gql),
            t('unlinkRecurring.done'),
            t('toasts.unlinkRecurringFailed'),
            (e, tr) => linkErrorMessage(e, tr, recurringErrorMessage),
          ),
      },
    ]);
  }

  const markApplied = (movementId: string) =>
    run(
      () => updateTransaction(movementId, { inProcess: false }, gql),
      t('markedApplied'),
      t('toasts.markAppliedFailed'),
    );

  const restore = (movementId: string) =>
    run(() => restoreTransaction(movementId, gql), t('cancel.restored'), t('toasts.restoreFailed'));

  return {
    busy,
    recalculate,
    askCancel,
    askDelete,
    askDeleteTransfer,
    askUndo,
    askUnlinkRecurring,
    markApplied,
    restore,
  };
}

export type DetailCommands = ReturnType<typeof useDetailCommands>;
