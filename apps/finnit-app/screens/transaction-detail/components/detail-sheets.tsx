import { useRouter } from 'expo-router';
import { useTranslations } from 'use-intl';

import { dayKeyOf, type DayKey } from '@finnit/core/finance/dates';
import type { TransactionDetailData } from '@finnit/core/transaction-detail/request';
import type { ConvertMode } from '@finnit/core/transfers/convert';
import { toast } from '@finnit/ui-native/components/ui/toaster';

import { LinkCardInstallmentSheet } from '@/components/card-installments/link-card-installment-sheet';
import { MergeDuplicateSheet } from '@/components/duplicates/merge-duplicate-sheet';
import { LinkLoanSheet } from '@/components/loan-links/link-loan-sheet';
import { UnlinkLoanSheet } from '@/components/loan-links/unlink-loan-sheet';
import { LinkRecurringSheet } from '@/components/recurring-links/link-recurring-sheet';
import { DirectionSheet } from '@/components/transaction-detail/direction-sheet';
import { TransactionEditSheet } from '@/components/transaction-detail/transaction-edit-sheet';
import { ConvertTransferSheet } from '@/components/transfers/convert-transfer-sheet';
import { useLocalizer } from '@/lib/i18n/i18n-provider';
import { emitTransactionsChanged } from '@/lib/transactions/events';

/** The sheet open over a movement's detail. */
export type DetailSheet =
  | { name: 'convert'; mode: ConvertMode }
  | {
      name:
        | 'edit'
        | 'card'
        | 'direction'
        | 'linkLoan'
        | 'unlinkLoan'
        | 'merge'
        | 'recurring';
    };

/** The open sheet of a movement's detail, each closing itself when done. */
export function DetailSheets({
  sheet,
  data,
  today,
  onClose,
  changed,
  refresh,
}: {
  sheet: DetailSheet | null;
  data: TransactionDetailData;
  today: DayKey;
  onClose: () => void;
  /** Reload the detail and tell the lists. */
  changed: () => void;
  refresh: () => void;
}) {
  const t = useTranslations('transaction');
  const tx = useTranslations('transfers');
  const tl = useTranslations('debts.links');
  const l = useLocalizer();
  const router = useRouter();
  const { view, transaction } = data;
  const done = (message: string) => {
    onClose();
    toast.success(message);
    changed();
  };

  switch (sheet?.name) {
    case 'merge':
      return (
        <MergeDuplicateSheet
          transaction={transaction}
          onClose={onClose}
          onMerged={(keptId) => {
            onClose();
            toast.success(l.t('duplicates.toasts.merged'));
            emitTransactionsChanged(null);
            // This one may be the copy that went: show the one that stays.
            if (keptId === view.id) refresh();
            else
              router.replace({
                pathname: '/transaction/[id]',
                params: { id: keptId },
              });
          }}
        />
      );
    case 'recurring':
      return (
        <LinkRecurringSheet
          transaction={transaction}
          onClose={onClose}
          onLinked={(name) => done(t('linkRecurring.done', { name }))}
        />
      );
    case 'convert': {
      if (!view.convertSource) return null;
      const mode = sheet.mode;
      return (
        <ConvertTransferSheet
          source={view.convertSource}
          mode={mode}
          onClose={onClose}
          onConverted={() =>
            done(
              tx(mode === 'cardPayment' ? 'cardPayment.done' : 'convert.done'),
            )
          }
        />
      );
    }
    case 'direction':
      return view.turn ? (
        <DirectionSheet
          change={view.turn}
          account={view.accountLabel}
          onClose={onClose}
          onChanged={() => {
            onClose();
            changed();
          }}
        />
      ) : null;
    case 'card':
      return (
        <LinkCardInstallmentSheet
          transaction={transaction}
          onClose={onClose}
          onChanged={done}
          onCreate={() => {
            onClose();
            router.push({
              pathname: '/new-debt',
              params: {
                kind: 'card_installments',
                account: transaction.accountId,
                amount: transaction.amount.toFixed(2),
                date: dayKeyOf(transaction.txnDate),
                name: view.title,
                tx: transaction.id,
              },
            });
          }}
        />
      );
    case 'linkLoan':
      return (
        <LinkLoanSheet
          transactionId={view.id}
          amountLabel={view.amount}
          onClose={onClose}
          onLinked={(name) => done(tl('done', { name }))}
        />
      );
    case 'unlinkLoan':
      return view.loan?.occurrenceId ? (
        <UnlinkLoanSheet
          occurrenceId={view.loan.occurrenceId}
          onClose={onClose}
          onUnlinked={() => done(tl('unlink.done'))}
        />
      ) : null;
    case 'edit':
      return (
        <TransactionEditSheet
          open
          transactionId={view.id}
          initial={data.form}
          rules={view.rules}
          subject={view.name}
          currency={data.currency}
          accounts={data.accounts}
          categories={data.categories}
          categoryKind={data.categoryKind}
          isTransfer={view.counterpart !== null}
          imported={view.sourceKind !== 'manual'}
          today={today}
          onClose={onClose}
          onSaved={(didChange) => {
            onClose();
            if (!didChange) {
              toast.info(t('toasts.noChanges'));
              return;
            }
            toast.success(t('toasts.saved'));
            changed();
          }}
        />
      );
    default:
      return null;
  }
}
