'use client';

import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';

import { toast } from '@finnit/ui/components/ui/toaster';

import { todayKey } from '@finnit/core/finance/dates';
import { linkLoanPayment } from '@finnit/core/debts/links';
import { payWithExpense } from '@finnit/core/recurring/api';
import {
  linkExpenseToPayment,
  payWithNewExpense,
  paymentMatchFor,
  type PayableOption,
} from '@finnit/core/recurring/pay';
import {
  duplicateCheck,
  planForDuplicateAnswer,
} from '@finnit/core/new-entry/duplicates';
import { createErrorKey } from '@finnit/core/new-entry/errors';
import { shouldAskPayment } from '@finnit/core/new-entry/entry-suggestion';
import {
  buildTransactionInput,
  hasErrors,
  similarTransactionsArgs,
  validateEntry,
  type CreateTransactionPayload,
} from '@finnit/core/new-entry/form';
import {
  CREATE_TRANSACTION_MUTATION,
  SIMILAR_TRANSACTIONS_QUERY,
  type SimilarTransaction,
} from '@finnit/core/new-entry/graphql';
import { receiptMatches } from '@finnit/core/receipts/prefill';
import { useLenderDialogs } from '@/components/debts/lender-dialogs/lender-dialogs-provider';
import { needsLenderSplit } from '@/lib/debts/lender-movement';
import { gql } from '@/lib/graphql/client';
import type { FlowState } from './use-flow-state';
import type { ReceiptCaptureActions } from './use-receipt-capture';

/** The sheet's closing animation: a lender dialog opens after it. */
const SHEET_CLOSE_MS = 320;

/**
 * Saving an expense or income: check for duplicates, create, link it to the
 * payment it pays, then upload the attachment. A personal loan's payment
 * the expense doesn't pay exactly goes to "Pagar a …" once the sheet
 * closes (prefilled with the expense, or with the expense already saved).
 */
export function useEntrySubmit(
  s: FlowState,
  receipts: ReceiptCaptureActions,
  finish: (title: string, description?: string) => void,
  onDone: () => void,
) {
  const t = useTranslations();
  const router = useRouter();
  const lender = useLenderDialogs();
  const { paying, payable, file } = s;

  /** "Ligar gasto" with another amount: split that expense in "Pagar a …". */
  function splitWithMovement(option: PayableOption, transactionId: string) {
    if (!option.debtId) return;
    lender.payWithMovement({
      debtId: option.debtId,
      dueDate: option.day,
      occurrenceId: option.occurrenceId,
      transactionId,
      delay: SHEET_CLOSE_MS,
      onSaved: () =>
        toast.success(
          t('newEntry.toasts.paymentLinked', { name: option.name }),
        ),
    });
  }

  const failed = (error: unknown) => {
    s.setBusy(null);
    s.setSubmitError(t(`newEntry.errors.${createErrorKey(error)}`));
  };

  async function startUpload(transactionId: string, created: boolean) {
    if (!file) return;
    s.setStep({ name: 'upload', transactionId, created });
    const ok = await s.attachment.upload(transactionId, file);
    if (!ok) return;
    router.refresh();
    if (created) {
      finish(
        t(`newEntry.toasts.${s.entry.type}`),
        t('newEntry.toasts.withAttachment'),
      );
    } else {
      finish(t('newEntry.toasts.attached'));
    }
  }

  async function createEntry(payload: CreateTransactionPayload) {
    s.setBusy('saving');
    s.setSubmitError(null);
    if (paying && payload.type === 'expense') {
      try {
        const result = await payWithNewExpense(paying, payload, gql);
        if (result.kind === 'needsLenderDialog') {
          // Nothing saved: the user splits it in "Pagar a …".
          s.setBusy(null);
          lender.payWithPrefill(result.prefill, {
            accounts: s.accounts,
            categories: s.categories,
            delay: SHEET_CLOSE_MS,
            onSaved: () =>
              toast.success(
                t('newEntry.toasts.paymentLinked', { name: paying.name }),
              ),
          });
          onDone();
          return;
        }
        const { transactionId } = result;
        router.refresh();
        s.setBusy(null);
        if (file && transactionId) await startUpload(transactionId, true);
        else finish(t('newEntry.toasts.paymentLinked', { name: paying.name }));
      } catch (error) {
        failed(error);
      }
      return;
    }
    try {
      const { createTransaction } = await gql<{
        createTransaction: { id: string };
      }>(CREATE_TRANSACTION_MUTATION, { input: payload });
      router.refresh();
      s.setBusy(null);
      const match =
        !file && payload.type === 'expense' && shouldAskPayment(s.entry)
          ? paymentMatchFor(
              {
                amount: payload.amount,
                currency: payload.currency,
                date: payload.txnDate,
                text: [payload.merchantName, payload.description]
                  .filter(Boolean)
                  .join(' '),
              },
              payable,
            )
          : null;
      if (match) {
        // An expense that looks like a pending payment: ask before closing.
        s.setStep({
          name: 'matchAsk',
          option: match,
          transactionId: createTransaction.id,
          saved: t(`newEntry.toasts.${payload.type}`),
        });
      } else if (file) {
        await startUpload(createTransaction.id, true);
      } else {
        finish(t(`newEntry.toasts.${payload.type}`));
      }
    } catch (error) {
      failed(error);
    }
  }

  async function submitEntry() {
    const errors = validateEntry(s.entry, todayKey());
    s.setEntryTried(true);
    s.setSubmitError(null);
    const account = s.accounts.find((a) => a.id === s.entry.accountId);
    if (hasErrors(errors) || !account) return;

    const payload = buildTransactionInput(s.entry, account);
    s.setPending(payload);
    s.setBusy('checking');
    let matches: SimilarTransaction[] = [];
    try {
      ({ similarTransactions: matches } = await gql<{
        similarTransactions: SimilarTransaction[];
      }>(SIMILAR_TRANSACTIONS_QUERY, similarTransactionsArgs(payload)));
    } catch {
      // The duplicate check is a convenience: if it fails, create anyway
      // (a real problem, e.g. no connection, shows up on create).
    }
    if (s.receipt) {
      const candidates = receiptMatches(s.receipt, matches);
      if (candidates.length > 0) {
        s.setBusy(null);
        s.setStep({ name: 'receiptMatch', matches: candidates });
        return;
      }
      await receipts.confirmReceipt();
      return;
    }
    const duplicates = duplicateCheck(matches);
    if (duplicates.kind === 'ask') {
      s.setBusy(null);
      s.setStep({ name: 'duplicates', matches: duplicates.matches });
      return;
    }
    await createEntry(payload);
  }

  function answerDuplicate(
    answer:
      | { kind: 'createAnyway' }
      | { kind: 'isThis'; transactionId: string },
  ) {
    const plan = planForDuplicateAnswer(answer, file !== null);
    if (plan.kind === 'create') {
      if (s.pending) void createEntry(s.pending);
    } else if (paying && answer.kind === 'isThis') {
      // It was already recorded: that movement pays the payment.
      void linkExisting(answer.transactionId);
    } else if (plan.kind === 'attachToExisting') {
      void startUpload(plan.transactionId, false);
    } else {
      finish(t('newEntry.toasts.alreadyRegistered'));
    }
  }

  async function answerMatch(link: boolean) {
    const step = s.step;
    if (step.name !== 'matchAsk') return;
    if (!link) return finish(step.saved);
    s.setBusy('saving');
    s.setSubmitError(null);
    try {
      await linkExpenseToPayment(step.option, step.transactionId, gql);
      router.refresh();
      s.setBusy(null);
      finish(t('newEntry.toasts.paymentLinked', { name: step.option.name }));
    } catch (error) {
      if (!needsLenderSplit(error)) return failed(error);
      // Saved, but not exactly that payment: split it in "Pagar a …".
      s.setBusy(null);
      splitWithMovement(step.option, step.transactionId);
      finish(step.saved);
    }
  }

  async function linkExisting(transactionId: string) {
    if (!paying) return;
    s.setBusy('saving');
    s.setSubmitError(null);
    try {
      if (paying.debtId) {
        await linkLoanPayment(paying.occurrenceId, transactionId, gql);
      } else {
        await payWithExpense(paying.occurrenceId, transactionId, gql);
      }
      router.refresh();
      s.setBusy(null);
      finish(
        t('newEntry.toasts.alreadyRegisteredLinked', { name: paying.name }),
      );
    } catch (error) {
      if (needsLenderSplit(error)) {
        s.setBusy(null);
        splitWithMovement(paying, transactionId);
        onDone();
        return;
      }
      failed(error);
      s.setStep({ name: 'entry' });
    }
  }

  /** "Omitir" after a failed upload: the movement is saved without it. */
  function skipUpload(created: boolean) {
    if (created) {
      finish(
        t(`newEntry.toasts.${s.entry.type}`),
        t('newEntry.toasts.withoutAttachment'),
      );
    } else {
      onDone();
    }
  }

  return {
    startUpload,
    skipUpload,
    submitEntry,
    answerDuplicate,
    answerMatch,
  };
}

export type EntrySubmitActions = ReturnType<typeof useEntrySubmit>;
