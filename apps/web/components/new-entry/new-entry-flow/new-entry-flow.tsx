'use client';

import * as React from 'react';

import { toast } from '@finnit/ui/components/ui/toaster';

import { usePendingReceipts } from '@/hooks/use-pending-receipts';
import { ReceiptMatchReview } from '@/components/receipts/receipt-match-review';
import { ScreenshotImportFlow } from '@/components/screenshots/screenshot-import-flow';
import { AttachmentUploadStatus } from '../attachment-upload-status';
import { DuplicateReview } from '../duplicate-review';
import { MatchAsk } from '../match-ask';
import { FlowHeader } from './flow-header';
import { DataStatus } from './steps/data-status';
import { EntryStep } from './steps/entry-step';
import { KindStep } from './steps/kind-step';
import { ReceiptStep } from './steps/receipt-step';
import { TransferStep } from './steps/transfer-step';
import type { NewEntryAction, NewEntryPrefill } from './types';
import { useEntrySubmit } from './use-entry-submit';
import { useFlowState } from './use-flow-state';
import { useFlowSteps } from './use-flow-steps';
import { useReceiptCapture } from './use-receipt-capture';
import { useStepTitle } from './use-step-title';

/**
 * "Nuevo movimiento", inside the sheet: pick the kind, fill the form, check
 * for duplicates, create, then upload the receipt. Expenses can start from
 * a receipt photo instead ("Escanear ticket"): the server reads it, the form
 * comes pre-filled, and confirming registers it with the photo attached.
 * Mounted while the sheet is open, so every opening starts fresh.
 */
export function NewEntryFlow({
  onDone,
  onLockChange,
  initialAction,
  prefill,
}: {
  onDone: () => void;
  /** True while closing would interrupt a save or an upload. */
  onLockChange: (locked: boolean) => void;
  /** Skip the kind step (the mobile "+" menu): open a form or the scanner. */
  initialAction?: NewEntryAction;
  /** Starting values of the form `initialAction` opens ("Pagar tarjeta"…). */
  prefill?: NewEntryPrefill;
}) {
  const s = useFlowState(prefill);
  const { data, step, busy, shotBusy, accounts } = s;
  const [initialApplied, setInitialApplied] = React.useState(!initialAction);

  const finish = (title: string, description?: string) => {
    toast.success(title, description ? { description } : undefined);
    onDone();
  };
  const capture = useReceiptCapture(s, finish);
  const { reader } = capture;
  const submit = useEntrySubmit(s, capture, finish, onDone);
  // Only the form the shortcut opened starts filled in.
  const nav = useFlowSteps(
    s,
    capture,
    finish,
    initialApplied ? undefined : prefill,
  );
  const title = useStepTitle(s, reader);
  const pendingReceipts = usePendingReceipts(
    step.name === 'kind' && data.status === 'ready',
  );

  React.useEffect(() => {
    onLockChange(
      busy !== null ||
        shotBusy ||
        s.attachment.state.status === 'uploading' ||
        reader.state.phase === 'uploading',
    );
  }, [
    busy,
    shotBusy,
    s.attachment.state.status,
    reader.state.phase,
    onLockChange,
  ]);

  // Started from a shortcut: once the accounts are loaded, go straight to
  // that step (adjusting state during render, so there's no extra paint of
  // the kind step). "Atrás" still leads to the kind step.
  if (
    !initialApplied &&
    data.status === 'ready' &&
    (!prefill?.pays || s.payableState !== null)
  ) {
    setInitialApplied(true);
    if (initialAction === 'receipt') capture.startCapture('kind');
    else if (initialAction === 'screenshot') nav.startScreenshot();
    else if (initialAction) nav.pickKind(initialAction);
  }

  const canGoBack =
    step.name !== 'kind' &&
    step.name !== 'upload' &&
    step.name !== 'matchAsk' &&
    busy === null &&
    !shotBusy &&
    reader.state.phase !== 'uploading';

  let body: React.ReactNode;
  if (data.status !== 'ready' || accounts.length === 0) {
    body = (
      <DataStatus
        status={data.status === 'ready' ? 'noAccounts' : data.status}
        onRetry={s.reload}
        onDone={onDone}
      />
    );
  } else if (step.name === 'kind') {
    body = (
      <KindStep
        accounts={accounts}
        pendingReceipts={pendingReceipts}
        onPick={nav.pickKind}
        onScanReceipt={() => capture.startCapture('kind')}
        onScreenshot={nav.startScreenshot}
        onResumeReceipt={(read) => {
          s.setCaptureFrom('kind');
          capture.applyReceipt(read, 'kind');
        }}
      />
    );
  } else if (step.name === 'entry') {
    body = (
      <EntryStep
        s={s}
        capture={capture}
        prefill={prefill}
        onSubmit={() => void submit.submitEntry()}
      />
    );
  } else if (step.name === 'receipt') {
    body = <ReceiptStep capture={capture} photo={s.photo} onClose={onDone} />;
  } else if (step.name === 'screenshot') {
    body = (
      <ScreenshotImportFlow
        accounts={accounts}
        categories={s.categories}
        onPhaseChange={s.setShotPhase}
        onBusyChange={s.setShotBusy}
        onManual={() => nav.pickKind('expense')}
        onDone={onDone}
      />
    );
  } else if (step.name === 'receiptMatch') {
    body = (
      <ReceiptMatchReview
        matches={step.matches}
        busy={busy !== null}
        error={s.submitError}
        onAttach={(transactionId) => void capture.confirmReceipt(transactionId)}
        onCreateNew={() => void capture.confirmReceipt()}
      />
    );
  } else if (step.name === 'transfer') {
    body = (
      <TransferStep
        s={s}
        cards={step.cards}
        prefill={prefill}
        onSubmit={() => void nav.submitTransfer()}
      />
    );
  } else if (step.name === 'matchAsk') {
    body = (
      <MatchAsk
        option={step.option}
        busy={busy !== null}
        error={s.submitError}
        onAnswer={(link) => void submit.answerMatch(link)}
      />
    );
  } else if (step.name === 'duplicates') {
    body = (
      <DuplicateReview
        matches={step.matches}
        hasAttachment={s.file !== null}
        busy={busy !== null}
        error={s.submitError}
        onIsThis={(transactionId) =>
          submit.answerDuplicate({ kind: 'isThis', transactionId })
        }
        onCreateAnyway={() => submit.answerDuplicate({ kind: 'createAnyway' })}
      />
    );
  } else {
    const target = step;
    body = (
      <AttachmentUploadStatus
        fileName={s.file?.name ?? ''}
        state={s.attachment.state}
        showCreated={target.created}
        onRetry={() =>
          void submit.startUpload(target.transactionId, target.created)
        }
        onSkip={() => submit.skipUpload(target.created)}
      />
    );
  }

  return (
    <>
      <FlowHeader
        title={title}
        onBack={canGoBack ? nav.goBack : null}
        showDescription={step.name === 'kind'}
      />
      {body}
    </>
  );
}
