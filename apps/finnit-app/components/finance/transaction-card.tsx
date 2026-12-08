import type * as React from 'react';
import { useRouter } from 'expo-router';
import { useTranslations } from 'use-intl';

import { maskTransactionRow, type TransactionRow } from '@finnit/core/finance/transactions';
import { CATEGORY_ICONS } from '@finnit/ui-native/lib/category-icons';
import { TransactionCard, type CardTone } from '@finnit/ui-native/components/finance/transaction-card';

import { useAmountsVisibility } from '@/lib/privacy/amounts-visibility';

/**
 * A movement in a list (history, Clasificar, account, dashboard), like the
 * web's TransactionListCard: the card opens its detail, where its actions are
 * (no "⋮" on the card).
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
  // "Ocultar montos": every list's rows (later pages too) masked here.
  const { hidden } = useAmountsVisibility();
  const amount = hidden ? maskTransactionRow(row).amount : row.amount;
  const pending = row.status === 'pending';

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
      amount={amount}
      icon={CATEGORY_ICONS[row.iconKey]}
      variant={pending || cancelled || row.variant === 'neutral' ? 'pending' : row.variant}
      link={row.link ? { kind: row.link, label: t(`finance.paymentLink.${row.link}`) } : undefined}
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
