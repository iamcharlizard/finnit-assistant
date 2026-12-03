'use client';

import * as React from 'react';

import { useAttachmentUpload } from '@/hooks/use-attachment-upload';
import { useNewEntryData } from '@/hooks/use-new-entry-data';
import { todayKey } from '@finnit/core/finance/dates';
import {
  emptyEntryDraft,
  emptyTransferDraft,
  type CreateTransactionPayload,
  type EntryDraft,
  type TransferDraft,
} from '@finnit/core/new-entry/form';
import type { ReceiptImport } from '@finnit/core/receipts/graphql';
import type { CheckField } from '@finnit/core/receipts/prefill';
import type { TransferLegCandidates } from '@finnit/core/transfers/legs';
import type { ScreenshotPhase } from '@/components/screenshots/screenshot-import-flow';
import type { LegPicks } from '../transfer-form';
import type { Busy, CaptureFrom, NewEntryPrefill, Step } from './types';
import { usePayable } from './use-payable';

/** Everything "Nuevo movimiento" keeps while the sheet is open. */
export function useFlowState(prefill: NewEntryPrefill | undefined) {
  const { state: data, reload } = useNewEntryData(true);
  const payableState = usePayable(prefill?.pays?.due);
  const payable = React.useMemo(() => payableState ?? [], [payableState]);
  const attachment = useAttachmentUpload();

  const [step, setStep] = React.useState<Step>({ name: 'kind' });
  const [entry, setEntry] = React.useState<EntryDraft>(() =>
    emptyEntryDraft('expense', todayKey()),
  );
  const [legs, setLegs] = React.useState<TransferLegCandidates | null>(null);
  const [legPicks, setLegPicks] = React.useState<LegPicks>({});
  const [transfer, setTransfer] = React.useState<TransferDraft>(() =>
    emptyTransferDraft(todayKey()),
  );
  const [file, setFile] = React.useState<File | null>(null);
  // Errors show after the first submit, then follow what the user types.
  const [entryTried, setEntryTried] = React.useState(false);
  const [transferTried, setTransferTried] = React.useState(false);
  const [submitError, setSubmitError] = React.useState<string | null>(null);
  const [busy, setBusy] = React.useState<Busy>(null);
  // The screenshot step's own phase (for the title) and whether it saves.
  const [shotPhase, setShotPhase] = React.useState<ScreenshotPhase>('capture');
  const [shotBusy, setShotBusy] = React.useState(false);
  const [pending, setPending] = React.useState<CreateTransactionPayload | null>(
    null,
  );
  // Receipt capture: the read import behind the form, its fields to check,
  // where the capture started and the photo picked.
  const [receipt, setReceipt] = React.useState<ReceiptImport | null>(null);
  const [check, setCheck] = React.useState<CheckField[]>([]);
  const [captureFrom, setCaptureFrom] = React.useState<CaptureFrom>('kind');
  const [photo, setPhoto] = React.useState<File | null>(null);

  const accounts = React.useMemo(
    () => (data.status === 'ready' ? data.accounts : []),
    [data],
  );
  const categories = React.useMemo(
    () => (data.status === 'ready' ? data.categories : []),
    [data],
  );

  const onlyAccount = accounts.length === 1 ? accounts[0]!.id : undefined;
  const freshExpense = (): EntryDraft => ({
    ...emptyEntryDraft('expense', todayKey()),
    accountId: onlyAccount,
  });

  /** The payment the expense pays ("Es el pago de…"), if any. */
  const paying =
    entry.type === 'expense' && entry.pays
      ? payable.find((o) => o.occurrenceId === entry.pays)
      : undefined;

  return {
    data,
    reload,
    payableState,
    payable,
    paying,
    attachment,
    accounts,
    categories,
    onlyAccount,
    freshExpense,
    step,
    setStep,
    entry,
    setEntry,
    legs,
    setLegs,
    legPicks,
    setLegPicks,
    transfer,
    setTransfer,
    file,
    setFile,
    entryTried,
    setEntryTried,
    transferTried,
    setTransferTried,
    submitError,
    setSubmitError,
    busy,
    setBusy,
    shotPhase,
    setShotPhase,
    shotBusy,
    setShotBusy,
    pending,
    setPending,
    receipt,
    setReceipt,
    check,
    setCheck,
    captureFrom,
    setCaptureFrom,
    photo,
    setPhoto,
  };
}

export type FlowState = ReturnType<typeof useFlowState>;
