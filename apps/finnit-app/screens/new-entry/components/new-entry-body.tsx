import { ActivityIndicator } from 'react-native';
import { useRouter } from 'expo-router';
import { useTranslations } from 'use-intl';
import { Landmark } from 'lucide-react-native';

import { todayKey } from '@finnit/core/finance/dates';
import {
  validateEntry,
  validateTransfer,
  type EntryDraft,
  type EntryKind,
  type TransferDraft,
} from '@finnit/core/new-entry/form';
import type { EntryAccount, EntryCategory } from '@finnit/core/new-entry/graphql';
import { hasCreditCard } from '@finnit/core/new-entry/options';
import type { PayableOption } from '@finnit/core/recurring/pay';
import type { CheckField } from '@finnit/core/receipts/prefill';
import type { TransferLegCandidates } from '@finnit/core/transfers/legs';
import { EmptyState } from '@finnit/ui-native/components/ui/empty-state';

import { DuplicateReview } from '@/components/new-entry/duplicate-review';
import { EntryForm } from '@/components/new-entry/entry-form/entry-form';
import { EntryKindPicker } from '@/components/new-entry/entry-kind-picker';
import { MatchAsk } from '@/components/new-entry/match-ask';
import { TransferForm, type LegPicks } from '@/components/new-entry/transfer-form';
import { ReceiptCapture } from '@/components/receipts/receipt-capture';
import { useCanConnectBank } from '@/lib/banks/bank-sync-available';
import type { useReceiptReader } from '@/lib/receipts/use-receipt-reader';
import type { Step } from './new-entry-steps';

/** What "Nuevo movimiento" shows on each step. */
export function NewEntryBody({
  step,
  loading,
  waitingScreenshot,
  accounts,
  categories,
  reader,
  onReceiptCancel,
  onPickKind,
  entry,
  onEntry,
  entryTried,
  check,
  payable,
  paysLocked,
  transfer,
  onTransfer,
  transferTried,
  legs,
  onLegs,
  legPicks,
  onLegPick,
  cardDueDate,
  busy,
  submitError,
  onMatchNo,
  onIsThis,
}: {
  step: Step;
  /** The accounts haven't loaded yet. */
  loading: boolean;
  /** Opened for a screenshot: its screen opens instead. */
  waitingScreenshot: boolean;
  accounts: EntryAccount[];
  categories: EntryCategory[];
  reader: ReturnType<typeof useReceiptReader>;
  onReceiptCancel: () => void;
  onPickKind: (kind: EntryKind | 'cardPayment') => void;
  entry: EntryDraft;
  onEntry: (draft: EntryDraft) => void;
  entryTried: boolean;
  check: CheckField[];
  payable: PayableOption[];
  paysLocked: boolean;
  transfer: TransferDraft;
  onTransfer: (draft: TransferDraft) => void;
  transferTried: boolean;
  legs: TransferLegCandidates | null;
  onLegs: (legs: TransferLegCandidates | null) => void;
  legPicks: LegPicks;
  onLegPick: (side: 'from' | 'to', id: string) => void;
  cardDueDate: string | undefined;
  busy: boolean;
  submitError: string | null;
  onMatchNo: () => void;
  onIsThis: (transactionId: string) => void;
}) {
  const t = useTranslations();
  const router = useRouter();
  const canConnectBank = useCanConnectBank();
  const today = todayKey();

  if (loading) return <ActivityIndicator style={{ marginVertical: 32 }} />;
  if (accounts.length === 0)
    return (
      <EmptyState
        icon={Landmark}
        title={t('newEntry.noAccounts.title')}
        description={t(canConnectBank ? 'newEntry.noAccounts.description' : 'newEntry.noAccounts.descriptionManual')}
        action={{
          label: canConnectBank ? t('common.connectBank') : t('accounts.add'),
          onPress: () => {
            router.back();
            if (canConnectBank) router.push('/connect-bank');
            else router.navigate('/accounts');
          },
        }}
      />
    );
  if (waitingScreenshot && step.name === 'kind') return <ActivityIndicator style={{ marginVertical: 32 }} />;

  switch (step.name) {
    case 'receipt':
      return (
        <ReceiptCapture
          state={reader.state}
          onPick={(file) => void reader.read(file)}
          onCancel={onReceiptCancel}
          onManual={() => {
            reader.reset();
            onPickKind('expense');
          }}
        />
      );
    case 'kind':
      return <EntryKindPicker onPick={onPickKind} withCardPayment={hasCreditCard(accounts)} />;
    case 'entry':
      return (
        <EntryForm
          check={check}
          draft={entry}
          onChange={onEntry}
          accounts={accounts}
          categories={categories}
          errors={entryTried ? validateEntry(entry, today) : {}}
          busy={busy}
          submitError={submitError}
          payable={payable}
          paysLocked={paysLocked}
        />
      );
    case 'transfer':
      return (
        <TransferForm
          legs={legs}
          onLegs={onLegs}
          legPicks={legPicks}
          onLegPick={onLegPick}
          draft={transfer}
          onChange={onTransfer}
          accounts={accounts}
          errors={transferTried ? validateTransfer(transfer, accounts, today) : {}}
          busy={busy}
          submitError={submitError}
          cardDueDate={cardDueDate}
          onlyCards={step.cards}
        />
      );
    case 'matchAsk':
      return <MatchAsk option={step.option} busy={busy} error={submitError} onNo={onMatchNo} />;
    case 'duplicates':
      return <DuplicateReview matches={step.matches} busy={busy} error={submitError} onIsThis={onIsThis} />;
  }
}
