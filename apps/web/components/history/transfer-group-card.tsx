'use client';

import * as React from 'react';
import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { ArrowLeftRight, Trash2 } from 'lucide-react';

import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuSeparator,
  ContextMenuTrigger,
} from '@finnit/ui/components/ui/context-menu';
import { toast } from '@finnit/ui/components/ui/toaster';
import {
  TransferGroupCard as TransferGroupCardView,
  type TransferSide,
} from '@finnit/ui/components/finance/transfer-group-card';

import {
  ConfirmDialog,
  type ConfirmRequest,
} from '@/components/admin/confirm-dialog';
import { useDisplayPreferences } from '@/components/preferences/display-preferences';
import { useTransactionDrawer } from '@/components/transaction-detail/transaction-drawer';
import { useLocalizer } from '@/lib/i18n/client';
import {
  isConflictReloaded,
  useConflictGuard,
} from '@/hooks/use-conflict-guard';
import {
  deleteTransfer,
  transactionErrorMessage,
} from '@finnit/core/transaction-detail/api';
import type { HistoryRow, TransferGroup } from '@finnit/core/history/view';

/**
 * The history's transfer card (@finnit/ui's TransferGroupCard) wired to
 * the detail drawer and deletion; compact per "Modo compacto en
 * transferencias". Right-click opens either side or deletes the transfer.
 */
export function TransferGroupCard({
  group,
  onDetailChange,
}: {
  group: TransferGroup;
  onDetailChange?: () => void;
}) {
  const t = useTranslations();
  const l = useLocalizer();
  const router = useRouter();
  const [confirm, setConfirm] = React.useState<ConfirmRequest | null>(null);
  const [deleting, setDeleting] = React.useState(false);
  // Read while the deletion is being confirmed.
  const guard = useConflictGuard('Transfer', confirm ? group.transferId : null);

  function askDelete() {
    setConfirm({
      title: t('history.deleteTransferTitle'),
      description: t('history.deleteTransferDescription'),
      confirmLabel: t('history.deleteTransfer'),
      destructive: true,
      onConfirm: () => {
        setConfirm(null);
        setDeleting(true);
        guard((run) => deleteTransfer(group.transferId, run))
          .then(() => {
            toast.success(t('history.transferDeleted'));
            onDetailChange?.();
            router.refresh();
          })
          .catch((error: unknown) => {
            if (!isConflictReloaded(error))
              toast.error(transactionErrorMessage(error, l.t));
          })
          .finally(() => setDeleting(false));
      },
    });
  }

  const status =
    group.status === 'cancelled'
      ? t('finance.cancelled')
      : group.status === 'pending'
        ? t('finance.pending')
        : group.status === 'inProcess'
          ? t('finance.inProcess')
          : t('finance.completed');
  const drawer = useTransactionDrawer();
  const { compactTransfers } = useDisplayPreferences();
  const openSide = (side: HistoryRow) =>
    drawer.open(side.id, { onChange: onDetailChange });
  return (
    <ContextMenu>
      <ContextMenuTrigger asChild>
        <TransferGroupCardView
          title={group.title}
          route={group.route}
          amount={group.amount}
          status={group.status}
          statusLabel={status}
          cardPayment={group.cardPayment}
          out={toSide(group.out, group.outLabel)}
          in={toSide(group.in, group.inLabel)}
          compact={compactTransfers}
          onOpenSide={(id) => drawer.open(id, { onChange: onDetailChange })}
          onDelete={askDelete}
          deleting={deleting}
          deleteLabel={t('history.deleteTransfer')}
          sidesLabel={t('history.transfer.sides')}
          openSideLabel={(name) => t('transaction.openDetail', { name })}
        />
      </ContextMenuTrigger>
      <ContextMenuContent className="min-w-56">
        {[group.out, group.in].map((side) => (
          <ContextMenuItem key={side.id} onSelect={() => openSide(side)}>
            <ArrowLeftRight aria-hidden />{' '}
            {t('history.rowMenu.openSide', { account: side.accountLabel })}
          </ContextMenuItem>
        ))}
        <ContextMenuSeparator />
        <ContextMenuItem
          variant="destructive"
          disabled={deleting}
          onSelect={askDelete}
        >
          <Trash2 aria-hidden /> {t('history.deleteTransfer')}
        </ContextMenuItem>
      </ContextMenuContent>
      <ConfirmDialog request={confirm} onClose={() => setConfirm(null)} />
    </ContextMenu>
  );
}

function toSide(row: HistoryRow, label: string): TransferSide {
  return {
    id: row.id,
    label,
    title: row.title,
    amount: row.amount,
    income: row.variant === 'income',
  };
}
