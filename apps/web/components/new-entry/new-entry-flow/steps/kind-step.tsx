'use client';

import type { EntryKind } from '@finnit/core/new-entry/form';
import type { EntryAccount } from '@finnit/core/new-entry/graphql';
import { hasCreditCard } from '@finnit/core/new-entry/options';
import type { ReceiptImport } from '@finnit/core/receipts/graphql';
import { PendingReceipts } from '@/components/receipts/pending-receipts';
import { ScanReceiptButton } from '@/components/receipts/scan-receipt-button';
import { ImportScreenshotButton } from '@/components/screenshots/import-screenshot-button';
import { EntryKindPicker } from '../../entry-kind-picker';

/** First step: what to record, or start from a receipt or a screenshot. */
export function KindStep({
  accounts,
  pendingReceipts,
  onPick,
  onScanReceipt,
  onScreenshot,
  onResumeReceipt,
}: {
  accounts: EntryAccount[];
  pendingReceipts: ReceiptImport[];
  onPick: (kind: EntryKind | 'cardPayment') => void;
  onScanReceipt: () => void;
  onScreenshot: () => void;
  onResumeReceipt: (read: ReceiptImport) => void;
}) {
  return (
    <div className="flex flex-col gap-4">
      <EntryKindPicker
        onPick={onPick}
        withCardPayment={hasCreditCard(accounts)}
      />
      <ScanReceiptButton variant="shortcut" onClick={onScanReceipt} />
      <ImportScreenshotButton onClick={onScreenshot} />
      <PendingReceipts receipts={pendingReceipts} onResume={onResumeReceipt} />
    </div>
  );
}
