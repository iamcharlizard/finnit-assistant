'use client';

import { useTranslations } from 'next-intl';

import { todayKey } from '@finnit/core/finance/dates';
import { validateEntry } from '@finnit/core/new-entry/form';
import { ReceiptSummary } from '@/components/receipts/receipt-summary';
import { ScanReceiptButton } from '@/components/receipts/scan-receipt-button';
import { EntryForm } from '../../entry-form/entry-form';
import type { NewEntryPrefill } from '../types';
import type { FlowState } from '../use-flow-state';
import type { ReceiptCaptureActions } from '../use-receipt-capture';

/** The expense or income form, pre-filled from a receipt when there is one. */
export function EntryStep({
  s,
  capture,
  prefill,
  onSubmit,
}: {
  s: FlowState;
  capture: ReceiptCaptureActions;
  prefill: NewEntryPrefill | undefined;
  onSubmit: () => void;
}) {
  const t = useTranslations();
  const { entry, receipt, check, busy } = s;
  return (
    <EntryForm
      draft={entry}
      onChange={s.setEntry}
      accounts={s.accounts}
      categories={s.categories}
      errors={s.entryTried ? validateEntry(entry, todayKey()) : {}}
      file={s.file}
      onFileChange={s.setFile}
      busy={busy !== null}
      busyLabel={
        busy === 'checking' ? t('newEntry.checking') : t('newEntry.saving')
      }
      submitError={s.submitError}
      onSubmit={onSubmit}
      payable={receipt ? [] : s.payable}
      paysLocked={
        Boolean(prefill?.pays) && entry.pays === prefill?.pays?.occurrenceId
      }
      receiptSlot={
        entry.type !== 'expense' ? undefined : receipt ? (
          <ReceiptSummary
            receipt={receipt}
            needsCheck={check.length > 0}
            busy={busy !== null}
            onDiscard={() => void capture.discardReceipt()}
          />
        ) : (
          <ScanReceiptButton
            variant="inline"
            onClick={() => capture.startCapture('entry')}
          />
        )
      }
      check={receipt ? check : []}
      showAttachment={!receipt}
    />
  );
}
