import * as React from 'react';
import { useRouter } from 'expo-router';
import { useQuery } from 'urql';
import { useTranslations } from 'use-intl';
import { Pencil, RefreshCw, Wallet } from 'lucide-react-native';

import { cardPayTarget } from '@finnit/core/accounts/card-pay';
import { CARD_PERIODS_PAGE, CARD_PERIODS_QUERY, type CardPeriodsResult } from '@finnit/core/accounts/card-period';
import type { AccountSummary } from '@finnit/core/accounts/view';
import { TwView } from '@finnit/ui-native/lib/tw';
import { Button } from '@finnit/ui-native/components/ui/button';

import { BalanceUpdateSheet } from '@/components/accounts/balance-update-sheet';
import { EditAccountSheet } from '@/components/accounts/edit-account/edit-account-sheet';
import { toastSaved } from '@/lib/feedback/toasts';
import { useLocalizer } from '@/lib/i18n/i18n-provider';
import { emitTransactionsChanged, useOnTransactionsChanged } from '@/lib/transactions/events';
import { requestWidgetSync } from '@/lib/widget/sync';

/**
 * The account's actions at the top of its page: "Pagar tarjeta" (credit
 * cards: the cycle to pay, `cardPayTarget`, as a transfer to the card),
 * "Actualizar saldo" (every account not archived, as on the web: the
 * difference is saved as an adjustment) and "Editar" (every account but
 * "Efectivo"; only its pencil when there are other buttons).
 */
export function AccountActionsRow({ account, holderName }: { account: AccountSummary; holderName: string }) {
  const t = useTranslations();
  const l = useLocalizer();
  const router = useRouter();
  const [editing, setEditing] = React.useState(false);
  const [updating, setUpdating] = React.useState(false);
  const isCredit = account.type === 'credit';
  const [periods, refetch] = useQuery<CardPeriodsResult>({
    query: CARD_PERIODS_QUERY,
    variables: { accountId: account.id, first: CARD_PERIODS_PAGE, after: null },
    pause: !isCredit,
  });
  useOnTransactionsChanged(() => {
    if (isCredit) refetch({ requestPolicy: 'network-only' });
  });
  const canEdit = !account.defaultCash;
  const canPay = isCredit && !account.archived;
  const canUpdate = !account.archived;
  if (!canPay && !canUpdate && !canEdit) return null;

  function pay() {
    const draft = cardPayTarget(periods.data?.creditCardPeriods.edges.map((e) => e.node) ?? []);
    router.push({
      pathname: '/new-entry',
      params: {
        action: 'transfer',
        to: account.id,
        ...(draft?.amount ? { amount: draft.amount } : {}),
        ...(draft ? { due: draft.dueDate } : {}),
      },
    });
  }

  return (
    <TwView className="flex-row gap-2 px-1">
      {canPay ? <Button className="flex-1" size="sm" icon={Wallet} label={t('cards.period.pay')} onPress={pay} /> : null}
      {canUpdate ? (
        <Button
          className={canPay || canEdit ? 'flex-1' : 'self-start'}
          size="sm"
          variant="outline"
          icon={RefreshCw}
          label={t('accounts.balanceUpdate.action')}
          accessibilityLabel={t('accounts.balanceUpdate.actionLabel', { name: account.label })}
          onPress={() => setUpdating(true)}
        />
      ) : null}
      {canEdit ? (
        canUpdate ? (
          <Button size="icon-sm" variant="outline" icon={Pencil} label={t('accounts.edit')} onPress={() => setEditing(true)} />
        ) : (
          <Button className="self-start" size="sm" variant="outline" icon={Pencil} label={t('accounts.edit')} onPress={() => setEditing(true)} />
        )
      ) : null}
      {updating ? (
        <BalanceUpdateSheet
          account={account}
          onClose={() => setUpdating(false)}
          onSaved={() => {
            setUpdating(false);
            toastSaved(t('accounts.toasts.balanceSaved'), l.t);
            emitTransactionsChanged();
            requestWidgetSync();
          }}
        />
      ) : null}
      {editing ? (
        <EditAccountSheet
          account={account}
          holderName={holderName}
          onClose={() => setEditing(false)}
          onSaved={(change) => {
            setEditing(false);
            // Archiving or unarchiving says so itself (with its undo).
            if (!change) toastSaved(t('accounts.editDialog.saved'), l.t);
            emitTransactionsChanged();
            requestWidgetSync();
          }}
        />
      ) : null}
    </TwView>
  );
}
