'use client';

import * as React from 'react';
import { useTranslations } from 'next-intl';

import { ConfirmDialog } from '@/components/admin/confirm-dialog';
import type { TransactionDetailData } from '@/lib/transaction-detail/load';
import { AttachmentsCard } from '../attachments-card';
import { useDetailHost } from '../detail-host';
import { TransactionFacts } from '../transaction-facts';
import { TransactionSummary } from '../transaction-summary';
import { useMovementActions } from '../use-movement-actions';
import { InstallmentsLinkLine } from '../installments-link-line';
import { DetailActionBar } from './components/detail-action-bar';
import { DetailDialogs } from './components/detail-dialogs';
import type { DetailDialog } from './types';
import { useActionList } from './use-action-list';
import { useDetailCommands } from './use-detail-commands';

/** One movement (in the drawer or modal): its data, edits, files and deletion. */
export function TransactionDetailScreen({
  data,
}: {
  data: TransactionDetailData;
}) {
  const host = useDetailHost();
  const tt = useTranslations('transaction');
  const { view } = data;
  const [dialog, setDialog] = React.useState<DetailDialog>(null);
  const commands = useDetailCommands(view.id);

  const movement = useMovementActions({
    onDeleted: () => host.close({ deleted: true }),
    onChanged: () => host.refresh(),
  });
  const askDelete = () =>
    void movement.askDelete({
      id: view.id,
      accountLabel: view.accountLabel,
      deleteNotes: view.deleteNotes,
      canCancel: view.canCancel,
      version: data.transaction.version ?? null,
    });
  const actions = useActionList({
    view,
    commands,
    movement,
    askDelete,
    open: setDialog,
  });

  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-5">
      <TransactionSummary view={view} />
      {view.bankDifference ? (
        <section className="flex flex-col gap-1 rounded-card bg-track/60 p-4 text-sm">
          <h2 className="font-bold text-on-background">
            {tt('bankDifference.title')}
          </h2>
          <p className="text-on-surface-variant">
            {tt('bankDifference.explain')}
          </p>
        </section>
      ) : null}

      <DetailActionBar
        onEdit={() => setDialog('edit')}
        onMarkApplied={view.inProcess ? commands.markApplied : null}
        applying={commands.applying}
        actions={actions}
      />
      {view.installmentsReversal ? (
        <InstallmentsLinkLine link={view.installmentsReversal} />
      ) : null}
      {view.movedToInstallments ? (
        <InstallmentsLinkLine link={view.movedToInstallments} />
      ) : null}
      {view.deleteBlock ? (
        <p className="-mt-2 text-xs text-on-surface-variant">
          {tt(`deleteBlocked.${view.deleteBlock}`)}
        </p>
      ) : null}

      <div className="grid gap-5 @3xl:grid-cols-2">
        <TransactionFacts
          view={view}
          merchant={data.form.merchantName}
          description={data.form.description}
          onOpenTransaction={host.show}
        />
        <AttachmentsCard
          transactionId={view.id}
          attachments={view.attachments}
        />
      </div>

      <DetailDialogs data={data} dialog={dialog} onDialog={setDialog} />
      <ConfirmDialog
        request={commands.confirm}
        onClose={commands.closeConfirm}
      />
      {movement.dialog}
    </div>
  );
}
