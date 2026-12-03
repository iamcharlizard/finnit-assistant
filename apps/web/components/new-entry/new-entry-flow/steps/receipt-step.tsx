'use client';

import { ReceiptCapture } from '@/components/receipts/receipt-capture';
import { ReceiptReadFailed } from '@/components/receipts/receipt-read-failed';
import { ReceiptReading } from '@/components/receipts/receipt-reading';
import type { ReceiptCaptureActions } from '../use-receipt-capture';

/** "Escanear ticket": pick the photo, wait for the read, or why it failed. */
export function ReceiptStep({
  capture,
  photo,
  onClose,
}: {
  capture: ReceiptCaptureActions;
  photo: File | null;
  onClose: () => void;
}) {
  const { reader } = capture;
  const state = reader.state;
  if (state.phase === 'reading' || state.phase === 'ready') {
    return <ReceiptReading onCancel={capture.cancelCapture} />;
  }
  if (state.phase === 'failed' && state.receiptId !== null) {
    return (
      <ReceiptReadFailed
        reason={
          state.reason as
            | 'readFailed'
            | 'timeout'
            | 'discarded'
            | 'alreadyConfirmed'
        }
        onManual={capture.captureByHand}
        onOtherPhoto={capture.captureAnotherPhoto}
        onKeepWaiting={reader.keepWaiting}
        onClose={onClose}
      />
    );
  }
  return (
    <ReceiptCapture
      state={state}
      file={photo}
      onPick={capture.pickPhoto}
      onManual={capture.captureByHand}
    />
  );
}
