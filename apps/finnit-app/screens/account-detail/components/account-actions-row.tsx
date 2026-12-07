import * as React from 'react';
import { useRouter } from 'expo-router';
import { useQuery } from 'urql';
import { useTranslations } from 'use-intl';
import { Pencil, Wallet } from 'lucide-react-native';

import { cardPayTarget } from '@finnit/core/accounts/card-pay';
import { CARD_PERIODS_PAGE, CARD_PERIODS_QUERY, type CardPeriodsResult } from '@finnit/core/accounts/card-period';
import type { AccountSummary } from '@finnit/core/accounts/view';
import { TwView } from '@finnit/ui-native/lib/tw';
import { Button } from '@finnit/ui-native/components/ui/button';
import { toast } from '@finnit/ui-native/components/ui/toaster';

import { EditAccountSheet } from '@/components/accounts/edit-account/edit-account-sheet';
import { emitTransactionsChanged, useOnTransactionsChanged } from '@/lib/transactions/events';
import { requestWidgetSync } from '@/lib/widget/sync';

/**
 * The account's actions at the top of its page: "Pagar tarjeta" (credit
 * cards: the cycle to pay, `cardPayTarget`, as a transfer to the card) and
 * "Editar" (every account but "Efectivo").
 */
export function AccountActionsRow({ account, holderName }: { account: AccountSummary; holderName: string }) {
  const t = useTranslations();
  const router = useRouter();
  const [editing, setEditing] = React.useState(false);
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
  if (!isCredit && !canEdit) return null;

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
      {isCredit && !account.archived ? (
        <Button className="flex-1" size="sm" icon={Wallet} label={t('cards.period.pay')} onPress={pay} />
      ) : null}
      {canEdit ? (
        <Button
          className={isCredit && !account.archived ? 'flex-1' : 'self-start'}
          size="sm"
          variant="outline"
          icon={Pencil}
          label={t('accounts.edit')}
          onPress={() => setEditing(true)}
        />
      ) : null}
      {editing ? (
        <EditAccountSheet
          account={account}
          holderName={holderName}
          onClose={() => setEditing(false)}
          onSaved={() => {
            setEditing(false);
            toast.success(t('accounts.editDialog.saved'));
            emitTransactionsChanged();
            requestWidgetSync();
          }}
        />
      ) : null}
    </TwView>
  );
}
