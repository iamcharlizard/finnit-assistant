import * as React from 'react';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useQuery } from 'urql';
import { useTranslations } from 'use-intl';

import { isDayKey, todayKey } from '@finnit/core/finance/dates';
import {
  emptyEntryDraft,
  emptyTransferDraft,
  type EntryDraft,
  type EntryKind,
  type TransferDraft,
} from '@finnit/core/new-entry/form';
import { NEW_ENTRY_DATA_QUERY, type NewEntryData } from '@finnit/core/new-entry/graphql';
import { isCardPayment } from '@finnit/core/new-entry/options';
import {
  PAYABLE_PAYMENTS_QUERY,
  payableOptions,
  payableVariables,
  prefillForPayment,
  type PayablePaymentsResult,
} from '@finnit/core/recurring/pay';
import type { ReceiptImport } from '@finnit/core/receipts/graphql';
import { prefillFromReceipt, type CheckField } from '@finnit/core/receipts/prefill';
import type { TransferLegCandidates } from '@finnit/core/transfers/legs';
import { Button } from '@finnit/ui-native/components/ui/button';

import type { LegPicks } from '@/components/new-entry/transfer-form';
import { FormSheetScreen } from '@/components/shell/form-sheet';
import { useLocalizer } from '@/lib/i18n/i18n-provider';
import { useReceiptReader } from '@/lib/receipts/use-receipt-reader';
import { NewEntryBody } from './components/new-entry-body';
import { backTargetOf, type Step } from './components/new-entry-steps';
import { useNewEntrySubmit } from './components/use-new-entry-submit';
import { useFooterAction, useStepTitle } from './components/use-step-chrome';

/**
 * "Nuevo movimiento" (the web's NewEntryFlow): gasto, ingreso or
 * transferencia, with the look-alike check before creating. The "+"
 * shortcuts open it on a step (`?action=`).
 */
export function NewEntryScreen() {
  const t = useTranslations();
  const router = useRouter();
  // Shortcuts may fill the form in: "Pagar tarjeta" (a transfer to the card
  // with what is left of its cycle) and "Registrar intereses" (an expense).
  const { action, to, account, amount, category, merchant, due, receipt: receiptId, screenshot: screenshotId, pays, paysDue } =
    useLocalSearchParams<{
      /** "Registrar el gasto" from a scheduled payment: the expense pays it (occurrence id, and its day). */
      pays?: string;
      paysDue?: string;
      /** A receipt already read (offline queue, its notification): its review. */
      receipt?: string;
      /** A bank app screenshot already read: its review screen. */
      screenshot?: string;
      action?: string;
      to?: string;
      account?: string;
      amount?: string;
      category?: string;
      merchant?: string;
      due?: string;
    }>();
  const [{ data, fetching }] = useQuery<NewEntryData>({ query: NEW_ENTRY_DATA_QUERY, requestPolicy: 'cache-and-network' });
  const accounts = React.useMemo(() => (data?.accounts.edges ?? []).map((e) => e.node), [data]);
  const categories = React.useMemo(() => data?.categories ?? [], [data]);
  const l = useLocalizer();
  // The payments an expense can pay ("Es el pago de…"); the one it comes from is always in range.
  const [payableResult] = useQuery<PayablePaymentsResult>({
    query: PAYABLE_PAYMENTS_QUERY,
    variables: React.useMemo(() => payableVariables(todayKey(), isDayKey(paysDue) ? paysDue : undefined), [paysDue]),
  });
  const payable = React.useMemo(
    () => (payableResult.data ? payableOptions(payableResult.data.upcomingPayments, todayKey(), l) : []),
    [payableResult.data, l],
  );
  const payableReady = !pays || Boolean(payableResult.data) || Boolean(payableResult.error);
  const onlyAccount = accounts.length === 1 ? accounts[0]!.id : undefined;

  const [step, setStep] = React.useState<Step>({ name: 'kind' });
  const [entry, setEntry] = React.useState<EntryDraft>(() => emptyEntryDraft('expense', todayKey()));
  const [transfer, setTransfer] = React.useState<TransferDraft>(() => emptyTransferDraft(todayKey()));
  const [legs, setLegs] = React.useState<TransferLegCandidates | null>(null);
  const [legPicks, setLegPicks] = React.useState<LegPicks>({});
  const [entryTried, setEntryTried] = React.useState(false);
  const [transferTried, setTransferTried] = React.useState(false);
  const [receipt, setReceipt] = React.useState<ReceiptImport | null>(null);
  const [check, setCheck] = React.useState<CheckField[]>([]);
  const reader = useReceiptReader();
  const submit = useNewEntrySubmit({
    step,
    setStep,
    accounts,
    payable,
    entry,
    transfer,
    legs,
    legPicks,
    receipt,
    onEntryTried: () => setEntryTried(true),
    onTransferTried: () => setTransferTried(true),
  });
  const { busy, setSubmitError } = submit;

  // A read receipt: the expense form, filled from it, with fields to double-check.
  React.useEffect(() => {
    if (reader.state.phase !== 'ready') return;
    const read = reader.state.receipt;
    const prefill = prefillFromReceipt(
      { ...emptyEntryDraft('expense', todayKey()), accountId: onlyAccount },
      read,
      accounts,
      categories,
      todayKey(),
    );
    setEntry(prefill.draft);
    setCheck(prefill.check);
    setReceipt(read);
    setEntryTried(false);
    setStep({ name: 'entry' });
    reader.reset();
  }, [reader.state, reader, accounts, categories, onlyAccount]);

  const [initialApplied, setInitialApplied] = React.useState(!action && !receiptId && !screenshotId);

  // Screenshots have screens of their own.
  React.useEffect(() => {
    if (screenshotId) router.replace({ pathname: '/screenshot/[id]', params: { id: screenshotId } });
    else if (action === 'screenshot') router.replace('/screenshot-import');
  }, [action, screenshotId, router]);

  function pickKind(kind: EntryKind | 'cardPayment') {
    setSubmitError(null);
    setReceipt(null);
    setCheck([]);
    // Only the form the shortcut opened starts filled in.
    const filled = !initialApplied;
    if (kind === 'transfer' || kind === 'cardPayment') {
      const cards = kind === 'cardPayment';
      // With a single card, it is already the destination.
      const openCards = accounts.filter((a) => a.type === 'credit' && !a.archived);
      setTransfer({
        ...emptyTransferDraft(todayKey()),
        ...(cards && openCards.length === 1 ? { toAccountId: openCards[0]!.id } : {}),
        ...(filled && to ? { toAccountId: to } : {}),
        ...(filled && amount ? { amount } : {}),
      });
      setLegPicks({});
      setTransferTried(false);
      setStep({ name: 'transfer', cards });
    } else {
      setEntry({
        ...emptyEntryDraft(kind, todayKey()),
        accountId: onlyAccount,
        ...(filled && account ? { accountId: account } : {}),
        ...(filled && amount ? { amount } : {}),
        ...(filled && category ? { categoryId: category, categoryPicked: true } : {}),
        ...(filled && merchant ? { merchant } : {}),
      });
      const paid = filled && kind === 'expense' && pays ? payable.find((o) => o.occurrenceId === pays) : undefined;
      if (paid) setEntry((draft) => prefillForPayment(paid, draft));
      setEntryTried(false);
      setStep({ name: 'entry' });
    }
  }

  // Opened from a "+" shortcut: straight to that step once accounts load.
  if (!initialApplied && data && payableReady) {
    setInitialApplied(true);
    if (action === 'expense' || action === 'income' || action === 'transfer' || action === 'cardPayment') pickKind(action);
    else if (action === 'receipt') setStep({ name: 'receipt' });
    else if (receiptId) {
      setStep({ name: 'receipt' });
      void reader.open(receiptId);
    }
  }

  const cardPayment = isCardPayment(accounts, transfer.toAccountId);
  const title = useStepTitle(step, entry.type, cardPayment);

  const backTarget = backTargetOf(step, action, receiptId);
  function goBack() {
    setSubmitError(null);
    // The expense is saved already: closing keeps it, unlinked.
    if (step.name === 'matchAsk') void submit.answerMatch(false);
    else if (backTarget === 'close') router.back();
    else if (backTarget) setStep(backTarget);
  }

  // The form's main button, pinned under the scrolling fields (the sheet's
  // footer): right above the keyboard while typing.
  const footerAction = useFooterAction(step, entry.type, cardPayment, busy, submit);

  return (
    <FormSheetScreen
      title={title}
      description={step.name === 'kind' ? t('newEntry.description') : undefined}
      back={
        backTarget
          ? {
              kind: backTarget === 'close' ? 'close' : 'back',
              label: backTarget === 'close' ? t('common.close') : t('newEntry.back'),
              onPress: goBack,
            }
          : null
      }
      footer={
        footerAction ? (
          <Button label={footerAction.label} disabled={busy !== null} onPress={footerAction.onPress} className="w-full" />
        ) : null
      }
    >
      <NewEntryBody
        step={step}
        loading={!data && fetching}
        waitingScreenshot={action === 'screenshot' || Boolean(screenshotId)}
        accounts={accounts}
        categories={categories}
        reader={reader}
        onReceiptCancel={() => {
          reader.reset();
          if (action || receiptId) router.back();
          else setStep({ name: 'kind' });
        }}
        onPickKind={pickKind}
        entry={entry}
        onEntry={setEntry}
        entryTried={entryTried}
        check={check}
        payable={receipt ? [] : payable}
        paysLocked={Boolean(pays) && entry.pays === pays}
        transfer={transfer}
        onTransfer={setTransfer}
        transferTried={transferTried}
        legs={legs}
        onLegs={setLegs}
        legPicks={legPicks}
        onLegPick={(side, id) => setLegPicks((current) => ({ ...current, [side]: id }))}
        cardDueDate={due && /^\d{4}-\d{2}-\d{2}$/.test(due) ? due : undefined}
        busy={busy !== null}
        submitError={submit.submitError}
        onMatchNo={() => void submit.answerMatch(false)}
        onIsThis={(transactionId) => submit.answerDuplicate({ kind: 'isThis', transactionId })}
      />
    </FormSheetScreen>
  );
}
