'use client';

import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';

import { toast } from '@finnit/ui/components/ui/toaster';

import { useReceiptReader } from '@/hooks/use-receipt-reader';
import { todayKey } from '@finnit/core/finance/dates';
import { createErrorKey } from '@finnit/core/new-entry/errors';
import {
  CONFIRM_RECEIPT_MUTATION,
  DISCARD_RECEIPT_MUTATION,
  type ReceiptImport,
} from '@finnit/core/receipts/graphql';
import {
  buildConfirmInput,
  prefillFromReceipt,
} from '@finnit/core/receipts/prefill';
import { gql } from '@/lib/graphql/client';
import { leftoverReceiptId } from '@/lib/receipts/reader';
import { discardQuietly } from './discard-quietly';
import type { CaptureFrom } from './types';
import type { FlowState } from './use-flow-state';

/**
 * "Escanear ticket": the photo is read on the server, the expense form comes
 * pre-filled, and confirming registers it with the photo attached.
 */
export function useReceiptCapture(
  s: FlowState,
  finish: (title: string, description?: string) => void,
) {
  const t = useTranslations();
  const router = useRouter();

  function applyReceipt(read: ReceiptImport, from: CaptureFrom) {
    const base =
      from === 'entry' && s.entry.type === 'expense'
        ? s.entry
        : s.freshExpense();
    const prefill = prefillFromReceipt(
      base,
      read,
      s.accounts,
      s.categories,
      todayKey(),
    );
    s.setEntry(prefill.draft);
    s.setCheck(prefill.check);
    s.setReceipt(read);
    s.setFile(null);
    s.setEntryTried(false);
    s.setSubmitError(null);
    s.setStep({ name: 'entry' });
  }

  const reader = useReceiptReader((read) => applyReceipt(read, s.captureFrom));

  function startCapture(from: CaptureFrom) {
    s.setCaptureFrom(from);
    s.setPhoto(null);
    s.setSubmitError(null);
    reader.reset();
    s.setStep({ name: 'receipt' });
  }

  function pickPhoto(next: File) {
    s.setPhoto(next);
    void reader.read(next);
  }

  /** Leave the capture (cancel, back): the import, if any, is discarded. */
  function cancelCapture() {
    const leftover = leftoverReceiptId(reader.state);
    if (leftover) discardQuietly(leftover);
    reader.reset();
    s.setStep(s.captureFrom === 'entry' ? { name: 'entry' } : { name: 'kind' });
  }

  function captureAnotherPhoto() {
    const leftover = leftoverReceiptId(reader.state);
    if (leftover) discardQuietly(leftover);
    s.setPhoto(null);
    reader.reset();
  }

  /**
   * "Capturar a mano": the receipt couldn't be read, so the import is
   * discarded and the photo (if it went up fine) becomes a normal
   * attachment of the expense.
   */
  function captureByHand() {
    const state = reader.state;
    const leftover = leftoverReceiptId(state);
    if (leftover) discardQuietly(leftover);
    const photoUploaded = state.phase === 'failed' && state.receiptId !== null;
    s.setFile(photoUploaded ? s.photo : null);
    reader.reset();
    if (s.captureFrom !== 'entry' || s.entry.type !== 'expense') {
      s.setEntry(s.freshExpense());
    }
    s.setReceipt(null);
    s.setCheck([]);
    s.setEntryTried(false);
    s.setSubmitError(null);
    s.setStep({ name: 'entry' });
  }

  async function discardReceipt() {
    if (!s.receipt) return;
    s.setBusy('saving');
    try {
      await gql(DISCARD_RECEIPT_MUTATION, { id: s.receipt.id });
      s.setReceipt(null);
      s.setCheck([]);
      toast.success(t('receipts.toasts.discarded'));
    } catch {
      toast.error(t('receipts.errors.discardFailed'));
    } finally {
      s.setBusy(null);
    }
  }

  async function confirmReceipt(attachToTransactionId?: string) {
    if (!s.receipt) return;
    s.setBusy('saving');
    s.setSubmitError(null);
    try {
      await gql(CONFIRM_RECEIPT_MUTATION, {
        id: s.receipt.id,
        input: buildConfirmInput(s.entry, attachToTransactionId),
      });
      router.refresh();
      s.setBusy(null);
      if (attachToTransactionId) {
        finish(t('receipts.toasts.attached'));
      } else {
        finish(t('newEntry.toasts.expense'), t('receipts.toasts.created'));
      }
    } catch (error) {
      s.setBusy(null);
      s.setSubmitError(t(`newEntry.errors.${createErrorKey(error)}`));
    }
  }

  return {
    reader,
    applyReceipt,
    startCapture,
    pickPhoto,
    cancelCapture,
    captureAnotherPhoto,
    captureByHand,
    discardReceipt,
    confirmReceipt,
  };
}

export type ReceiptCaptureActions = ReturnType<typeof useReceiptCapture>;
