import * as React from 'react';
import { ActivityIndicator } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useQuery } from 'urql';
import { useTranslations } from 'use-intl';
import { Landmark } from 'lucide-react-native';

import { linkLoanPayment } from '@finnit/core/debts/links';
import { accountLabel } from '@finnit/core/finance/accounts';
import { isDayKey, todayKey } from '@finnit/core/finance/dates';
import {
  duplicateCheck,
  planForDuplicateAnswer,
} from '@finnit/core/new-entry/duplicates';
import { createErrorKey } from '@finnit/core/new-entry/errors';
import {
  buildTransactionInput,
  buildTransferInput,
  emptyEntryDraft,
  emptyTransferDraft,
  hasErrors,
  similarTransactionsArgs,
  validateEntry,
  validateTransfer,
  type CreateTransactionPayload,
  type EntryDraft,
  type EntryKind,
  type TransferDraft,
} from '@finnit/core/new-entry/form';
import {
  CREATE_TRANSACTION_MUTATION,
  CREATE_TRANSFER_MUTATION,
  NEW_ENTRY_DATA_QUERY,
  SIMILAR_TRANSACTIONS_QUERY,
  type NewEntryData,
  type SimilarTransaction,
} from '@finnit/core/new-entry/graphql';
import { hasCreditCard, isCardPayment } from '@finnit/core/new-entry/options';
import { payWithExpense } from '@finnit/core/recurring/api';
import {
  createPaymentExpense,
  PAYABLE_PAYMENTS_QUERY,
  payableOptions,
  payableVariables,
  paymentMatchFor,
  linkExpenseToPayment,
  prefillForPayment,
  type PayableOption,
  type PayablePaymentsResult,
} from '@finnit/core/recurring/pay';
import {
  CONFIRM_RECEIPT_MUTATION,
  type ReceiptImport,
} from '@finnit/core/receipts/graphql';
import {
  buildConfirmInput,
  prefillFromReceipt,
  type CheckField,
} from '@finnit/core/receipts/prefill';
import { Button } from '@finnit/ui-native/components/ui/button';
import { EmptyState } from '@finnit/ui-native/components/ui/empty-state';
import { toast } from '@finnit/ui-native/components/ui/toaster';

import { DuplicateReview } from '@/components/new-entry/duplicate-review';
import { MatchAsk } from '@/components/new-entry/match-ask';
import { ReceiptCapture } from '@/components/receipts/receipt-capture';
import { useReceiptReader } from '@/lib/receipts/use-receipt-reader';
import { fileQueue } from '@/lib/offline/file-queue';
import { EntryForm } from '@/components/new-entry/entry-form';
import { EntryKindPicker } from '@/components/new-entry/entry-kind-picker';
import {
  TransferForm,
  type LegPicks,
} from '@/components/new-entry/transfer-form';
import { useGql } from '@/lib/graphql/runner';
import { useLocalizer } from '@/lib/i18n/i18n-provider';
import { emitTransactionsChanged } from '@/lib/transactions/events';
import { requestWidgetSync } from '@/lib/widget/sync';
import { FormSheetScreen } from '@/components/shell/form-sheet';
import {
  legChoice,
  type TransferLegCandidates,
} from '@finnit/core/transfers/legs';

type Step =
  | { name: 'kind' }
  | { name: 'entry' }
  /** `cards`: "Pago a tarjeta de crédito", only cards as the destination. */
  | { name: 'transfer'; cards?: boolean }
  | { name: 'receipt' }
  | { name: 'duplicates'; matches: SimilarTransaction[] }
  /** Saved; it looks like a pending payment: "¿Es el pago de…?". */
  | { name: 'matchAsk'; option: PayableOption; transactionId: string; saved: string };
type Busy = 'checking' | 'saving' | null;

/**
 * "Nuevo movimiento" (the web's NewEntryFlow): gasto, ingreso or
 * transferencia, with the look-alike check before creating. The "+"
 * shortcuts open it on a step (`?action=`).
 */
export function NewEntryScreen() {
  const t = useTranslations();
  const router = useRouter();
  const gql = useGql();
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
  const [{ data, fetching }] = useQuery<NewEntryData>({
    query: NEW_ENTRY_DATA_QUERY,
    requestPolicy: 'cache-and-network',
  });
  const accounts = React.useMemo(
    () => (data?.accounts.edges ?? []).map((e) => e.node),
    [data],
  );
  const categories = data?.categories ?? [];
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
  const [entry, setEntry] = React.useState<EntryDraft>(() =>
    emptyEntryDraft('expense', todayKey()),
  );
  const [transfer, setTransfer] = React.useState<TransferDraft>(() =>
    emptyTransferDraft(todayKey()),
  );
  const [legs, setLegs] = React.useState<TransferLegCandidates | null>(null);
  const [legPicks, setLegPicks] = React.useState<LegPicks>({});
  const [entryTried, setEntryTried] = React.useState(false);
  const [transferTried, setTransferTried] = React.useState(false);
  const [submitError, setSubmitError] = React.useState<string | null>(null);
  const [busy, setBusy] = React.useState<Busy>(null);
  const [pending, setPending] = React.useState<CreateTransactionPayload | null>(
    null,
  );
  const [receipt, setReceipt] = React.useState<ReceiptImport | null>(null);
  const [check, setCheck] = React.useState<CheckField[]>([]);
  const reader = useReceiptReader();
  const today = todayKey();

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
      const openCards = accounts.filter(
        (a) => a.type === 'credit' && !a.archived,
      );
      setTransfer({
        ...emptyTransferDraft(todayKey()),
        ...(cards && openCards.length === 1
          ? { toAccountId: openCards[0]!.id }
          : {}),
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
        ...(filled && category
          ? { categoryId: category, categoryPicked: true }
          : {}),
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
    if (
      action === 'expense' ||
      action === 'income' ||
      action === 'transfer' ||
      action === 'cardPayment'
    )
      pickKind(action);
    else if (action === 'receipt') setStep({ name: 'receipt' });
    else if (receiptId) {
      setStep({ name: 'receipt' });
      void reader.open(receiptId);
    }
  }

  const finish = (message: string) => {
    toast.success(message);
    emitTransactionsChanged();
    router.back();
  };

  /** The payment the expense pays ("Es el pago de…"), if any. */
  const paying = entry.type === 'expense' && entry.pays ? payable.find((o) => o.occurrenceId === entry.pays) : undefined;

  async function createEntry(payload: CreateTransactionPayload) {
    setBusy('saving');
    setSubmitError(null);
    try {
      if (paying && payload.type === 'expense') {
        await createPaymentExpense(paying, payload, gql);
        setBusy(null);
        requestWidgetSync();
        finish(t('newEntry.toasts.paymentLinked', { name: paying.name }));
        return;
      }
      const { createTransaction } = await gql<{ createTransaction: { id: string } }>(CREATE_TRANSACTION_MUTATION, { input: payload });
      setBusy(null);
      const saved = t(`newEntry.toasts.${payload.type}`);
      // An expense that looks like a pending payment: ask before closing.
      const match =
        payload.type === 'expense'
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
    } catch (error) {
      setBusy(null);
      setSubmitError(t(`newEntry.errors.${createErrorKey(error)}`));
    }
  }

  async function confirmReceipt() {
    if (!receipt) return;
    setBusy('saving');
    setSubmitError(null);
    try {
      await gql(CONFIRM_RECEIPT_MUTATION, {
        id: receipt.id,
        input: buildConfirmInput(entry),
      });
      setBusy(null);
      await fileQueue.reviewed(receipt.id);
      toast.success(t('receipts.toasts.created'));
      finish(t('newEntry.toasts.expense'));
    } catch (error) {
      setBusy(null);
      setSubmitError(t(`newEntry.errors.${createErrorKey(error)}`));
    }
  }

  async function submitEntry() {
    const errors = validateEntry(entry, todayKey());
    setEntryTried(true);
    setSubmitError(null);
    const account = accounts.find((a) => a.id === entry.accountId);
    if (hasErrors(errors) || !account) return;
    if (receipt) {
      await confirmReceipt();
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

  function answerDuplicate(
    answer:
      | { kind: 'createAnyway' }
      | { kind: 'isThis'; transactionId: string },
  ) {
    const plan = planForDuplicateAnswer(answer, false);
    if (plan.kind === 'create') {
      if (pending) void createEntry(pending);
    } else if (paying && answer.kind === 'isThis') {
      // It was already recorded: that movement pays the payment.
      void linkExisting(answer.transactionId);
    } else {
      finish(t('newEntry.toasts.alreadyRegistered'));
    }
  }

  async function answerMatch(link: boolean) {
    if (step.name !== 'matchAsk') return;
    if (!link) return finish(step.saved);
    setBusy('saving');
    setSubmitError(null);
    try {
      await linkExpenseToPayment(step.option, step.transactionId, gql);
      setBusy(null);
      requestWidgetSync();
      finish(t('newEntry.toasts.paymentLinked', { name: step.option.name }));
    } catch (error) {
      setBusy(null);
      setSubmitError(t(`newEntry.errors.${createErrorKey(error)}`));
    }
  }

  async function linkExisting(transactionId: string) {
    if (!paying) return;
    setBusy('saving');
    setSubmitError(null);
    try {
      if (paying.debtId) await linkLoanPayment(paying.occurrenceId, transactionId, gql);
      else await payWithExpense(paying.occurrenceId, transactionId, gql);
      setBusy(null);
      requestWidgetSync();
      finish(t('newEntry.toasts.alreadyRegisteredLinked', { name: paying.name }));
    } catch (error) {
      setBusy(null);
      setSubmitError(t(`newEntry.errors.${createErrorKey(error)}`));
      setStep({ name: 'entry' });
    }
  }

  async function submitTransfer() {
    const errors = validateTransfer(transfer, accounts, todayKey());
    setTransferTried(true);
    setSubmitError(null);
    if (hasErrors(errors)) return;
    const to = accounts.find((a) => a.id === transfer.toAccountId)!;
    const cardPayment = to.type === 'credit';
    const input = buildTransferInput(
      transfer,
      t(
        cardPayment
          ? 'newEntry.defaultCardPaymentDescription'
          : 'newEntry.defaultTransferDescription',
        {
          account: accountLabel(to),
        },
      ),
      {
        from: legs ? legChoice(legs.from, legPicks.from) : null,
        to: legs ? legChoice(legs.to, legPicks.to) : null,
      },
    );
    setBusy('saving');
    try {
      await gql(CREATE_TRANSFER_MUTATION, { input });
      setBusy(null);
      finish(
        t(
          cardPayment
            ? 'newEntry.toasts.cardPayment'
            : 'newEntry.toasts.transfer',
        ),
      );
    } catch (error) {
      setBusy(null);
      setSubmitError(t(`newEntry.errors.${createErrorKey(error)}`));
    }
  }

  const title =
    step.name === 'entry'
      ? t(`newEntry.titles.${entry.type}`)
      : step.name === 'transfer'
        ? step.cards || isCardPayment(accounts, transfer.toAccountId)
          ? t('newEntry.titles.cardPayment')
          : t('newEntry.titles.transfer')
        : step.name === 'duplicates'
          ? t('newEntry.titles.duplicates')
          : step.name === 'matchAsk'
            ? t('newEntry.matchAsk.title', { name: step.option.name })
          : step.name === 'receipt'
            ? t('receipts.titles.capture')
            : t('newEntry.title');
  const busyLabel =
    busy === 'checking' ? t('newEntry.checking') : t('newEntry.saving');

  /*
   * Back within the flow: from the look-alikes to the form, and from a
   * receipt's expense to the camera. On the step a shortcut opened (the
   * "+" already lists the kinds) it closes the sheet instead of showing
   * the kind picker.
   */
  const backTarget: Step | 'close' | null =
    step.name === 'matchAsk'
      ? 'close'
      : step.name === 'duplicates'
      ? { name: 'entry' }
      : step.name === 'entry' && (action === 'receipt' || receiptId)
        ? { name: 'receipt' }
        : action
          ? 'close'
          : step.name === 'kind'
            ? null
            : { name: 'kind' };
  function goBack() {
    setSubmitError(null);
    // The expense is saved already: closing keeps it, unlinked.
    if (step.name === 'matchAsk') void answerMatch(false);
    else if (backTarget === 'close') router.back();
    else if (backTarget) setStep(backTarget);
  }

  let body: React.ReactNode;
  if (!data && fetching)
    body = <ActivityIndicator style={{ marginVertical: 32 }} />;
  else if (accounts.length === 0)
    body = (
      <EmptyState
        icon={Landmark}
        title={t('newEntry.noAccounts.title')}
        description={t('newEntry.noAccounts.description')}
        action={{
          label: t('common.connectBank'),
          onPress: () => {
            router.back();
            router.push('/connect-bank');
          },
        }}
      />
    );
  else if ((action === 'screenshot' || screenshotId) && step.name === 'kind')
    body = <ActivityIndicator style={{ marginVertical: 32 }} />;
  else if (step.name === 'receipt')
    body = (
      <ReceiptCapture
        state={reader.state}
        onPick={(file) => void reader.read(file)}
        onCancel={() => {
          reader.reset();
          if (action || receiptId) router.back();
          else setStep({ name: 'kind' });
        }}
        onManual={() => {
          reader.reset();
          pickKind('expense');
        }}
      />
    );
  else if (step.name === 'kind')
    body = (
      <EntryKindPicker
        onPick={pickKind}
        withCardPayment={hasCreditCard(accounts)}
      />
    );
  else if (step.name === 'entry')
    body = (
      <EntryForm
        check={check}
        draft={entry}
        onChange={setEntry}
        accounts={accounts}
        categories={categories}
        errors={entryTried ? validateEntry(entry, today) : {}}
        busy={busy !== null}
        submitError={submitError}
        payable={receipt ? [] : payable}
        paysLocked={Boolean(pays) && entry.pays === pays}
      />
    );
  else if (step.name === 'transfer')
    body = (
      <TransferForm
        legs={legs}
        onLegs={setLegs}
        legPicks={legPicks}
        onLegPick={(side, id) =>
          setLegPicks((current) => ({ ...current, [side]: id }))
        }
        draft={transfer}
        onChange={setTransfer}
        accounts={accounts}
        errors={
          transferTried ? validateTransfer(transfer, accounts, today) : {}
        }
        busy={busy !== null}
        submitError={submitError}
        cardDueDate={due && /^\d{4}-\d{2}-\d{2}$/.test(due) ? due : undefined}
        onlyCards={step.cards}
      />
    );
  else if (step.name === 'matchAsk')
    body = (
      <MatchAsk
        option={step.option}
        busy={busy !== null}
        error={submitError}
        onNo={() => void answerMatch(false)}
      />
    );
  else
    body = (
      <DuplicateReview
        matches={step.matches}
        busy={busy !== null}
        error={submitError}
        onIsThis={(transactionId) =>
          answerDuplicate({ kind: 'isThis', transactionId })
        }
      />
    );

  // The form's main button, pinned under the scrolling fields (the sheet's
  // footer): right above the keyboard while typing.
  const footerAction =
    step.name === 'entry'
      ? {
          label: busy ? busyLabel : t(`newEntry.submit.${entry.type}`),
          onPress: () => void submitEntry(),
        }
      : step.name === 'transfer'
        ? {
            label: busy
              ? busyLabel
              : isCardPayment(accounts, transfer.toAccountId)
                ? t('newEntry.submit.cardPayment')
                : t('newEntry.submit.transfer'),
            onPress: () => void submitTransfer(),
          }
        : step.name === 'duplicates'
          ? {
              label: busy
                ? t('newEntry.saving')
                : t('newEntry.duplicates.createAnyway'),
              onPress: () => answerDuplicate({ kind: 'createAnyway' }),
            }
          : step.name === 'matchAsk'
            ? {
                label: busy ? t('newEntry.saving') : t('newEntry.matchAsk.yes'),
                onPress: () => void answerMatch(true),
              }
            : null;

  return (
    <FormSheetScreen
      title={title}
      description={step.name === 'kind' ? t('newEntry.description') : undefined}
      back={
        backTarget
          ? {
              kind: backTarget === 'close' ? 'close' : 'back',
              label:
                backTarget === 'close' ? t('common.close') : t('newEntry.back'),
              onPress: goBack,
            }
          : null
      }
      footer={
        footerAction ? (
          <Button
            label={footerAction.label}
            disabled={busy !== null}
            onPress={footerAction.onPress}
            className="w-full"
          />
        ) : null
      }
    >
      {body}
    </FormSheetScreen>
  );
}
