import * as React from 'react';
import { Alert } from 'react-native';
import { useRouter } from 'expo-router';
import { useTranslations } from 'use-intl';

import {
  deleteTransfer,
  transactionErrorMessage,
} from '@finnit/core/transaction-detail/api';
import type { HistoryRow, TransferGroup } from '@finnit/core/history/view';
import {
  TransferGroupCard as TransferGroupCardView,
  type TransferSide,
} from '@finnit/ui-native/components/finance/transfer-group-card';
import { toast } from '@finnit/ui-native/components/ui/toaster';

import { ActionsMenu } from '@/components/shell/actions-menu';
import { useGql } from '@/lib/graphql/runner';
import { useLocalizer } from '@/lib/i18n/i18n-provider';
import { useDisplayPreferences } from '@/lib/preferences/display-preferences';
import { emitTransactionsChanged } from '@/lib/transactions/events';

/**
 * The history's transfer card (ui-native's TransferGroupCard) wired to the
 * detail and its "⋮" menu (each side, delete); compact per "Modo compacto
 * en transferencias".
 */
export function TransferGroupCard({ group }: { group: TransferGroup }) {
  const t = useTranslations();
  const l = useLocalizer();
  const gql = useGql();
  const router = useRouter();
  const { compactTransfers } = useDisplayPreferences();
  const [deleting, setDeleting] = React.useState(false);
  const open = (id: string) =>
    router.push({ pathname: '/transaction/[id]', params: { id } });

  function askDelete() {
    Alert.alert(
      t('history.deleteTransferTitle'),
      t('history.deleteTransferDescription'),
      [
        { text: t('common.cancel'), style: 'cancel' },
        {
          text: t('history.deleteTransfer'),
          style: 'destructive',
          onPress: () => {
            setDeleting(true);
            deleteTransfer(group.transferId, gql)
              .then(() => {
                toast.success(t('history.transferDeleted'));
                emitTransactionsChanged(null);
              })
              .catch((e: unknown) =>
                toast.error(transactionErrorMessage(e, l.t)),
              )
              .finally(() => setDeleting(false));
          },
        },
      ],
    );
  }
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
      menu={
        <ActionsMenu
          label={t('transaction.menu.label', { name: group.title })}
          actions={[
            {
              key: 'out',
              label: t('history.rowMenu.openSide', {
                account: group.out.accountLabel,
              }),
              icon: 'arrow.up.right',
              onPress: () => open(group.out.id),
            },
            {
              key: 'in',
              label: t('history.rowMenu.openSide', {
                account: group.in.accountLabel,
              }),
              icon: 'arrow.down.left',
              onPress: () => open(group.in.id),
            },
            {
              key: 'delete',
              label: t('history.deleteTransfer'),
              icon: 'trash',
              destructive: true,
              disabled: deleting,
              onPress: askDelete,
            },
          ]}
        />
      }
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
