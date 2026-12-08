import { useRouter } from 'expo-router';
import { useTranslations } from 'use-intl';

import {
  maskTransferGroup,
  type HistoryRow,
  type TransferGroup,
} from '@finnit/core/history/view';
import {
  TransferGroupCard as TransferGroupCardView,
  type TransferSide,
} from '@finnit/ui-native/components/finance/transfer-group-card';

import { useDisplayPreferences } from '@/lib/preferences/display-preferences';
import { useAmountsVisibility } from '@/lib/privacy/amounts-visibility';

/**
 * The history's transfer card (ui-native's TransferGroupCard): each side (or
 * the card, when compact per "Modo compacto en transferencias") opens its
 * detail, where the actions are, "Eliminar transferencia" among them.
 */
export function TransferGroupCard({ group: loaded }: { group: TransferGroup }) {
  const { hidden } = useAmountsVisibility();
  const group = hidden ? maskTransferGroup(loaded) : loaded;
  const t = useTranslations();
  const router = useRouter();
  const { compactTransfers } = useDisplayPreferences();
  const open = (id: string) =>
    router.push({ pathname: '/transaction/[id]', params: { id } });

  const status =
    group.status === 'cancelled'
      ? t('finance.cancelled')
      : group.status === 'pending'
        ? t('finance.pending')
        : group.status === 'inProcess'
          ? t('finance.inProcess')
          : t('finance.completed');
  return (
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
      onOpenSide={open}
      openSideLabel={(name) => t('transaction.openDetail', { name })}
    />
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
