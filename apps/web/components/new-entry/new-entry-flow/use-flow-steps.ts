'use client';

import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';

import { accountLabel } from '@finnit/core/finance/accounts';
import { todayKey } from '@finnit/core/finance/dates';
import { prefillForPayment } from '@finnit/core/recurring/pay';
import { createErrorKey } from '@finnit/core/new-entry/errors';
import {
  buildTransferInput,
  emptyEntryDraft,
  emptyTransferDraft,
  hasErrors,
  validateTransfer,
  type EntryDraft,
  type EntryKind,
} from '@finnit/core/new-entry/form';
import { CREATE_TRANSFER_MUTATION } from '@finnit/core/new-entry/graphql';
import { legChoice } from '@finnit/core/transfers/legs';
import { gql } from '@/lib/graphql/client';
import type { NewEntryPrefill } from './types';
import type { FlowState } from './use-flow-state';
import type { ReceiptCaptureActions } from './use-receipt-capture';

/** Moving between the flow's steps, and saving a transfer. */
export function useFlowSteps(
  s: FlowState,
  receipts: ReceiptCaptureActions,
  finish: (title: string, description?: string) => void,
  /** The shortcut's prefill, while it hasn't been applied yet. */
  filled: NewEntryPrefill | undefined,
) {
  const t = useTranslations();
  const router = useRouter();

  function pickKind(kind: EntryKind | 'cardPayment') {
    s.setSubmitError(null);
    s.setReceipt(null);
    s.setCheck([]);
    if (kind === 'transfer' || kind === 'cardPayment') {
      const cards = kind === 'cardPayment';
      // With a single card, it is already the destination.
      const openCards = s.accounts.filter(
        (a) => a.type === 'credit' && !a.archived,
      );
      s.setTransfer({
        ...emptyTransferDraft(todayKey()),
        ...(cards && openCards.length === 1
          ? { toAccountId: openCards[0]!.id }
          : {}),
        ...filled?.transfer,
      });
      s.setLegPicks({});
      s.setTransferTried(false);
      s.setStep({ name: 'transfer', cards });
    } else {
      const draft: EntryDraft = {
        ...emptyEntryDraft(kind, todayKey()),
        accountId: s.onlyAccount,
        ...filled?.entry,
      };
      const paid =
        kind === 'expense' && filled?.pays
          ? s.payable.find((o) => o.occurrenceId === filled.pays!.occurrenceId)
          : undefined;
      s.setEntry(paid ? prefillForPayment(paid, draft) : draft);
      s.setEntryTried(false);
      s.setStep({ name: 'entry' });
    }
  }

  function startScreenshot() {
    s.setSubmitError(null);
    s.setShotPhase('capture');
    s.setStep({ name: 'screenshot' });
  }

  async function submitTransfer() {
    const { transfer, accounts, legs, legPicks } = s;
    const errors = validateTransfer(transfer, accounts, todayKey());
    s.setTransferTried(true);
    s.setSubmitError(null);
    if (hasErrors(errors)) return;

    const to = accounts.find((a) => a.id === transfer.toAccountId)!;
    const cardPayment = to.type === 'credit';
    const input = buildTransferInput(
      transfer,
      t(
        cardPayment
          ? 'newEntry.defaultCardPaymentDescription'
          : 'newEntry.defaultTransferDescription',
        { account: accountLabel(to) },
      ),
      {
        from: legs ? legChoice(legs.from, legPicks.from) : null,
        to: legs ? legChoice(legs.to, legPicks.to) : null,
      },
    );
    s.setBusy('saving');
    try {
      await gql(CREATE_TRANSFER_MUTATION, { input });
      router.refresh();
      s.setBusy(null);
      finish(
        t(
          cardPayment
            ? 'newEntry.toasts.cardPayment'
            : 'newEntry.toasts.transfer',
        ),
      );
    } catch (error) {
      s.setBusy(null);
      s.setSubmitError(t(`newEntry.errors.${createErrorKey(error)}`));
    }
  }

  function goBack() {
    const step = s.step;
    s.setSubmitError(null);
    if (step.name === 'duplicates' || step.name === 'receiptMatch') {
      s.setStep({ name: 'entry' });
    } else if (step.name === 'receipt') {
      receipts.cancelCapture();
    } else if (step.name === 'screenshot') {
      s.setStep({ name: 'kind' });
    } else {
      // A read receipt stays pending (listed on the first step).
      s.setReceipt(null);
      s.setCheck([]);
      s.setStep({ name: 'kind' });
    }
  }

  return { pickKind, startScreenshot, submitTransfer, goBack };
}
