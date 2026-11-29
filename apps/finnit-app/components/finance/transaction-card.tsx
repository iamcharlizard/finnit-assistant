import type * as React from 'react';
import { useRouter } from 'expo-router';
import { useTranslations } from 'use-intl';

import type { TransactionRow } from '@finnit/core/finance/transactions';
import type { HistoryRow } from '@finnit/core/history/view';
import { CATEGORY_ICONS } from '@finnit/ui-native/lib/category-icons';
import type { DetailActionKey } from '@/lib/transactions/detail-action';
import { TransactionCard, type CardTone } from '@finnit/ui-native/components/finance/transaction-card';

import { ActionsMenu, type MenuAction } from '@/components/shell/actions-menu';


/**
 * A movement in a list (history, Clasificar, account, dashboard), like the
 * web's TransactionListCard: the card opens its detail; the "⋮" opens iOS's
 * menu with what can be done with it (the name is edited in "Editar").
 */
export function TransactionListCard({
  row,
  category,
  time,
  showStatus = false,
  selectable,
  selected,
  onSelectedChange,
  selectLabel,
  footer,
  className,
}: {
  row: TransactionRow;
  category?: string;
  time?: string;
  showStatus?: boolean;
  selectable?: boolean;
  selected?: boolean;
  onSelectedChange?: (checked: boolean) => void;
  selectLabel?: string;
  footer?: React.ReactNode;
  className?: string;
}) {
  const t = useTranslations();
  const router = useRouter();
  const pending = row.status === 'pending';

  // The detail opens and runs the chosen action (its sheets and checks live there).
  const openDetail = (action?: DetailActionKey) =>
    router.push({ pathname: '/transaction/[id]', params: action ? { id: row.id, action } : { id: row.id } });
  const menuActions = (r: TransactionRow): MenuAction[] => {
    const history = r as Partial<HistoryRow>;
    return [
      { key: 'details', label: t('transaction.menu.details'), icon: 'info.circle', onPress: () => openDetail() },
      { key: 'edit', label: t('transaction.edit'), icon: 'pencil', onPress: () => openDetail('edit') },
      ...(history.convert
        ? [{ key: 'convert', label: t('transfers.convert.action'), icon: 'arrow.left.arrow.right' as const, onPress: () => openDetail('convert') }]
        : []),
      ...(history.turn
        ? [
            {
              key: 'direction',
              label: t(history.turn.to === 'income' ? 'transaction.direction.toIncome' : 'transaction.direction.toExpense'),
              icon: history.turn.to === 'income' ? ('arrow.down.left' as const) : ('arrow.up.right' as const),
              onPress: () => openDetail('direction'),
            },
          ]
        : []),
      ...(history.canCancel
        ? [{ key: 'cancel', label: t('transaction.cancel.action'), icon: 'nosign' as const, onPress: () => openDetail('cancel') }]
        : []),
      ...(history.deletable
        ? [{ key: 'delete', label: t('transaction.delete'), icon: 'trash' as const, destructive: true, onPress: () => openDetail('delete') }]
        : []),
    ];
  };
  const cancelled = row.status === 'cancelled';

  return (
    <TransactionCard
      merchant={row.title}
      category={category ?? row.category}
      time={
        time ??
        (pending && !showStatus
          ? t('finance.withPending', { time: row.time })
          : row.status === 'inProcess' && !showStatus
            ? t('finance.withInProcess', { time: row.time })
            : cancelled && !showStatus
              ? t('finance.withCancelled', { time: row.time })
              : row.time)
      }
      amount={row.amount}
      icon={CATEGORY_ICONS[row.iconKey]}
      variant={pending || cancelled || row.variant === 'neutral' ? 'pending' : row.variant}
      status={
        showStatus || cancelled
          ? cancelled
            ? { label: t('finance.cancelled'), variant: 'cancelada' }
            : pending
            ? { label: t('finance.pending'), variant: 'pendiente' }
            : row.status === 'inProcess'
              ? { label: t('finance.inProcess'), variant: 'info' }
              : { label: t('finance.completed'), variant: 'completado' }
          : undefined
      }
      tone={toneOf(row)}
      isPrivate={row.isPrivate}
      privateLabel={t('finance.private')}
      onOpen={() => router.push({ pathname: '/transaction/[id]', params: { id: row.id } })}
      openLabel={t('transaction.openDetail', { name: row.title })}
      selectable={selectable}
      selected={selected}
      onSelectedChange={onSelectedChange}
      selectLabel={selectLabel}
      menu={<ActionsMenu label={t('transaction.menu.label', { name: row.title })} actions={menuActions(row)} />}
      footer={footer}
      className={className}
    />
  );
}

/**
 * The card's background by kind of movement: a transfer side (blue), money
 * in (green) or out (red). Cancelled ones and adjustments without a
 * direction stay plain.
 */
function toneOf(row: TransactionRow): CardTone | undefined {
  if (row.status === 'cancelled') return undefined;
  if ('transferId' in row && row.transferId) return 'transfer';
  return row.variant === 'neutral' ? undefined : row.variant;
}
