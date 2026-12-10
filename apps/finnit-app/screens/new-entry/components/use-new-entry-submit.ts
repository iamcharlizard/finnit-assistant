import * as React from 'react';
import { useRouter } from 'expo-router';
import { useTranslations } from 'use-intl';

import { linkLoanPayment } from '@finnit/core/debts/links';
import { accountLabel } from '@finnit/core/finance/accounts';
import { todayKey } from '@finnit/core/finance/dates';
import {
  duplicateCheck,
  planForDuplicateAnswer,
} from '@finnit/core/new-entry/duplicates';
import { createErrorKey } from '@finnit/core/new-entry/errors';
import { shouldAskPayment } from '@finnit/core/new-entry/entry-suggestion';
import {
  buildTransactionInput,
  buildTransferInput,
  hasErrors,
  similarTransactionsArgs,
  validateEntry,
  validateTransfer,
  type CreateTransactionPayload,
  type EntryDraft,
  type TransferDraft,
} from '@finnit/core/new-entry/form';
import {
  CREATE_TRANSACTION_MUTATION,
  CREATE_TRANSFER_MUTATION,
  SIMILAR_TRANSACTIONS_QUERY,
  type EntryAccount,
  type SimilarTransaction,
} from '@finnit/core/new-entry/graphql';
import { payWithExpense } from '@finnit/core/recurring/api';
import {
  linkExpenseToPayment,
  paymentMatchFor,
  payWithNewExpense,
  type PayableOption,
} from '@finnit/core/recurring/pay';
import {
  CONFIRM_RECEIPT_MUTATION,
  type ReceiptImport,
} from '@finnit/core/receipts/graphql';
import { buildConfirmInput } from '@finnit/core/receipts/prefill';
import {
  legChoice,
  type TransferLegCandidates,
} from '@finnit/core/transfers/legs';

import { openLenderPaymentAfterClose } from '@/components/debts/lender-payment/lender-payment-host';
import type { LegPicks } from '@/components/new-entry/transfer-form';
import { toastSaved } from '@/lib/feedback/toasts';
import { useGql } from '@/lib/graphql/runner';
import { fileQueue } from '@/lib/offline/file-queue';
import { emitTransactionsChanged } from '@/lib/transactions/events';
import { requestWidgetSync } from '@/lib/widget/sync';
import { lenderInsteadOfLink } from './lender-redirect';
import type { Busy, Step } from './new-entry-steps';

/**
 * Saving "Nuevo movimiento": the look-alike check, creating the expense or
 * income (paying a scheduled payment, or asking "¿Es el pago de…?"), a
 * receipt's expense, and transfers.
 */
export function useNewEntrySubmit({
  step,
  setStep,
  accounts,
  payable,
  entry,
  transfer,
  legs,
  legPicks,
  receipt,
  onEntryTried,
  onTransferTried,
}: {
  step: Step;
  setStep: (step: Step) => void;
  accounts: EntryAccount[];
  payable: PayableOption[];
  entry: EntryDraft;
  transfer: TransferDraft;
  legs: TransferLegCandidates | null;
  legPicks: LegPicks;
  receipt: ReceiptImport | null;
  onEntryTried: () => void;
  onTransferTried: () => void;
}) {
  const t = useTranslations();
  const router = useRouter();
  const gql = useGql();
  const [busy, setBusy] = React.useState<Busy>(null);
  const [submitError, setSubmitError] = React.useState<string | null>(null);
  const [pending, setPending] = React.useState<CreateTransactionPayload | null>(null);

  const finish = (message: string, description?: string) => {
    toastSaved(message, t, { description });
    emitTransactionsChanged();
    router.back();
  };

  /**
   * Closes the form ("Pagar a …" takes over); `saved` when the expense was
   * already saved, so it says so.
   */
  const leave = (saved?: string) => {
    setBusy(null);
    if (saved) toastSaved(saved, t);
    emitTransactionsChanged();
    router.back();
  };

  /** Runs a save; a failure shows under the form. */
  async function saving(action: () => Promise<void>, onError?: () => void) {
    setBusy('saving');
    setSubmitError(null);
    try {
      await action();
    } catch (error) {
      setBusy(null);
      setSubmitError(t(`newEntry.errors.${createErrorKey(error)}`));
      onError?.();
    }
  }

  /** The payment the expense pays ("Es el pago de…"), if any. */
  const paying = entry.type === 'expense' && entry.pays ? payable.find((o) => o.occurrenceId === entry.pays) : undefined;

  const createEntry = (payload: CreateTransactionPayload) =>
    saving(async () => {
      if (paying && payload.type === 'expense') {
        const result = await payWithNewExpense(paying, payload, gql);
        setBusy(null);
        if (result.kind === 'needsLenderDialog') {
          // A personal loan's payment with another amount: nothing was
          // saved; the user splits it in "Pagar a …", which rises once
          // this form has gone.
          const { prefill } = result;
          router.back();
          openLenderPaymentAfterClose({
            target: prefill.target,
            name: prefill.lenderName,
            prefill,
            from: { debtId: paying.debtId!, dueDate: paying.day, occurrenceId: paying.occurrenceId, accountId: prefill.accountId },
          });
          return;
        }
        requestWidgetSync();
        finish(t('newEntry.toasts.paymentLinked', { name: paying.name }));
        return;
      }
      const { createTransaction } = await gql<{ createTransaction: { id: string } }>(CREATE_TRANSACTION_MUTATION, { input: payload });
      setBusy(null);
      const saved = t(`newEntry.toasts.${payload.type}`);
      // An expense that looks like a pending payment: ask before closing.
      const match =
        payload.type === 'expense' && shouldAskPayment(entry)
          ? paymentMatchFor(
              {
                amount: payload.amount,
                currency: payload.currency,
                date: payload.txnDate,
                text: [payload.merchantName, payload.description].filter(Boolean).join(' '),
              },
              payable,
            )
          : null;
      if (match) {
        emitTransactionsChanged();
        setStep({ name: 'matchAsk', option: match, transactionId: createTransaction.id, saved });
        return;
      }
      finish(saved);
    });

  const confirmReceipt = (current: ReceiptImport) =>
    saving(async () => {
      await gql(CONFIRM_RECEIPT_MUTATION, {
        id: current.id,
        input: buildConfirmInput(entry),
      });
      setBusy(null);
      await fileQueue.reviewed(current.id);
      finish(t('newEntry.toasts.expense'), t('receipts.toasts.created'));
    });

  async function submitEntry() {
    const errors = validateEntry(entry, todayKey());
    onEntryTried();
    setSubmitError(null);
    const account = accounts.find((a) => a.id === entry.accountId);
    if (hasErrors(errors) || !account) return;
    if (receipt) {
      await confirmReceipt(receipt);
      return;
    }
    const payload = buildTransactionInput(entry, account);
    setPending(payload);
    setBusy('checking');
    let matches: SimilarTransaction[] = [];
    try {
      ({ similarTransactions: matches } = await gql<{
        similarTransactions: SimilarTransaction[];
      }>(SIMILAR_TRANSACTIONS_QUERY, similarTransactionsArgs(payload)));
    } catch {
      // The look-alike check is a convenience: create anyway.
    }
    const duplicates = duplicateCheck(matches);
    if (duplicates.kind === 'ask') {
      setBusy(null);
      setStep({ name: 'duplicates', matches: duplicates.matches });
      return;
    }
    await createEntry(payload);
  }

  /** It was already recorded: that movement pays the payment. */
  const linkExisting = (option: PayableOption, transactionId: string) =>
    saving(
      async () => {
        try {
          if (option.debtId) await linkLoanPayment(option.occurrenceId, transactionId, gql);
          else await payWithExpense(option.occurrenceId, transactionId, gql);
        } catch (error) {
          if (await lenderInsteadOfLink(error, option, transactionId, { gql, close: () => leave() })) return;
          throw error;
        }
        setBusy(null);
        requestWidgetSync();
        finish(t('newEntry.toasts.alreadyRegisteredLinked', { name: option.name }));
      },
      () => setStep({ name: 'entry' }),
    );

  function answerDuplicate(answer: { kind: 'createAnyway' } | { kind: 'isThis'; transactionId: string }) {
    const plan = planForDuplicateAnswer(answer, false);
    if (plan.kind === 'create') {
      if (pending) void createEntry(pending);
    } else if (paying && answer.kind === 'isThis') {
      void linkExisting(paying, answer.transactionId);
    } else {
      finish(t('newEntry.toasts.alreadyRegistered'));
    }
  }

  async function answerMatch(link: boolean) {
    if (step.name !== 'matchAsk') return;
    if (!link) return finish(step.saved);
    const { option, transactionId, saved } = step;
    await saving(async () => {
      try {
        await linkExpenseToPayment(option, transactionId, gql);
      } catch (error) {
        // The expense is saved; another amount than the payment's is split in "Pagar a …".
        if (await lenderInsteadOfLink(error, option, transactionId, { gql, close: () => leave(saved) })) return;
        throw error;
      }
      setBusy(null);
      requestWidgetSync();
      finish(t('newEntry.toasts.paymentLinked', { name: option.name }));
    });
  }

  async function submitTransfer() {
    const errors = validateTransfer(transfer, accounts, todayKey());
    onTransferTried();
    setSubmitError(null);
    if (hasErrors(errors)) return;
    const to = accounts.find((a) => a.id === transfer.toAccountId)!;
    const cardPayment = to.type === 'credit';
    const input = buildTransferInput(
      transfer,
      t(cardPayment ? 'newEntry.defaultCardPaymentDescription' : 'newEntry.defaultTransferDescription', {
        account: accountLabel(to),
      }),
      {
        from: legs ? legChoice(legs.from, legPicks.from) : null,
        to: legs ? legChoice(legs.to, legPicks.to) : null,
      },
    );
    setBusy('saving');
    try {
      await gql(CREATE_TRANSFER_MUTATION, { input });
      setBusy(null);
      finish(t(cardPayment ? 'newEntry.toasts.cardPayment' : 'newEntry.toasts.transfer'));
    } catch (error) {
      setBusy(null);
      setSubmitError(t(`newEntry.errors.${createErrorKey(error)}`));
    }
  }

  return {
    busy,
    submitError,
    setSubmitError,
    finish,
    submitEntry,
    submitTransfer,
    answerDuplicate,
    answerMatch,
  };
}
