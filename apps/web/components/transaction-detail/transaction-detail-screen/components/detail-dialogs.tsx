'use client';

import * as React from 'react';
import { useTranslations } from 'next-intl';

import { toast } from '@finnit/ui/components/ui/toaster';

import { LinkCardInstallmentDialog } from '@/components/card-installments/link-card-installment-dialog';
import { LinkInstallmentsReversalDialog } from '@/components/card-installments/link-installments-reversal-dialog';
import { NewDebtDialog } from '@/components/debts/new-debt-dialog/new-debt-dialog';
import { MergeDuplicateDialog } from '@/components/duplicates/merge-duplicate-dialog';
import { LinkLoanDialog } from '@/components/loan-links/link-loan-dialog';
import { UnlinkLoanDialog } from '@/components/loan-links/unlink-loan-dialog';
import { LinkRecurringDialog } from '@/components/recurring-links/link-recurring-dialog';
import { ConvertTransferDialog } from '@/components/transfers/convert-transfer-dialog';
import { cardInstallmentPrefill } from '@finnit/core/debts/card-installment-links';
import {
  reversalPlanPrefill,
  type ApiInstallmentsReversalCandidate,
} from '@finnit/core/debts/installments-reversal';
import { useLocalizer } from '@/lib/i18n/client';
import type { TransactionDetailData } from '@/lib/transaction-detail/load';
import { useDetailHost } from '../../detail-host';
import { DirectionDialog } from '../../direction-dialog';
import { TransactionEditDialog } from '../../transaction-edit-dialog/transaction-edit-dialog';
import type { DetailDialog } from '../types';

/** The dialog the detail has open; each closes itself and reloads after a change. */
export function DetailDialogs({
  data,
  dialog,
  onDialog,
}: {
  data: TransactionDetailData;
  dialog: DetailDialog;
  onDialog: (dialog: DetailDialog) => void;
}) {
  const host = useDetailHost();
  const { t } = useLocalizer();
  const tt = useTranslations('transaction');
  const tx = useTranslations('transfers');
  const tl = useTranslations('debts.links');
  const { view } = data;
  // "Crear compra a meses" from the paso a meses: the purchase picked.
  const [reversalCandidate, setReversalCandidate] =
    React.useState<ApiInstallmentsReversalCandidate | null>(null);
  const close = () => onDialog(null);
  /** Closes, tells the user and reloads the detail. */
  const done = (message: string) => {
    close();
    toast.success(message);
    host.refresh();
  };

  switch (dialog) {
    case 'edit':
      return (
        <TransactionEditDialog
          transactionId={view.id}
          version={data.transaction.version ?? null}
          loaded={data.transaction as unknown as Record<string, unknown>}
          initial={data.form}
          rules={view.rules}
          subject={view.name}
          currency={data.currency}
          accounts={data.accounts}
          categories={data.categories}
          categoryKind={data.categoryKind}
          isTransfer={view.counterpart !== null}
          onClose={close}
          onSaved={({ changed, rule }) => {
            if (!changed) {
              close();
              toast(tt('toasts.noChanges'));
              return;
            }
            done(tt(rule ? 'toasts.ruleCreated' : 'toasts.saved'));
          }}
        />
      );
    case 'cardPayment':
    case 'convert':
      return view.convertSource ? (
        <ConvertTransferDialog
          source={view.convertSource}
          mode={dialog === 'cardPayment' ? 'cardPayment' : undefined}
          onClose={close}
          onConverted={() =>
            done(
              tx(
                dialog === 'cardPayment' ? 'cardPayment.done' : 'convert.done',
              ),
            )
          }
        />
      ) : null;
    case 'linkLoan':
      return (
        <LinkLoanDialog
          transactionId={view.id}
          amountLabel={view.amount}
          onClose={close}
          onLinked={(name) => done(tl('done', { name }))}
        />
      );
    case 'linkRecurring':
      return (
        <LinkRecurringDialog
          transaction={data.transaction}
          onClose={close}
          onLinked={(name) => done(tt('linkRecurring.done', { name }))}
        />
      );
    case 'linkCardInstallment':
      return (
        <LinkCardInstallmentDialog
          transaction={data.transaction}
          onClose={close}
          onChanged={done}
          onCreate={() => onDialog('newCardInstallment')}
        />
      );
    case 'newCardInstallment':
      return (
        <NewDebtDialog
          initialKind="card_installments"
          cardPrefill={cardInstallmentPrefill({
            id: data.transaction.id,
            accountId: data.transaction.accountId,
            amount: data.transaction.amount,
            txnDate: data.transaction.txnDate,
            name: view.title,
          })}
          today={data.today}
          onClose={close}
          onSaved={(_id, name) => done(t('debts.toasts.created', { name }))}
        />
      );
    case 'linkInstallmentsReversal':
      return (
        <LinkInstallmentsReversalDialog
          transaction={data.transaction}
          onClose={close}
          onChanged={done}
          onCreate={(candidate) => {
            setReversalCandidate(candidate);
            onDialog('newReversalPlan');
          }}
        />
      );
    case 'newReversalPlan':
      return reversalCandidate ? (
        <NewDebtDialog
          initialKind="card_installments"
          cardPrefill={reversalPlanPrefill(reversalCandidate, data.transaction)}
          today={data.today}
          onClose={close}
          onSaved={(_id, name) => done(t('debts.toasts.created', { name }))}
        />
      ) : null;
    case 'unlinkLoan':
      return view.loan?.occurrenceId ? (
        <UnlinkLoanDialog
          occurrenceId={view.loan.occurrenceId}
          onClose={close}
          onUnlinked={() => done(tl('unlink.done'))}
        />
      ) : null;
    case 'merge':
      return (
        <MergeDuplicateDialog
          transaction={data.transaction}
          onClose={close}
          onMerged={(keptId) => {
            close();
            toast.success(t('duplicates.toasts.merged'));
            // This one may be the copy that went: show the one that stays.
            if (keptId === view.id) host.refresh();
            else host.show(keptId);
          }}
        />
      );
    case 'direction':
      return view.turn ? (
        <DirectionDialog
          change={view.turn}
          account={view.accountLabel}
          onClose={close}
          onChanged={() => {
            close();
            host.refresh();
          }}
        />
      ) : null;
    default:
      return null;
  }
}
