'use client';

import * as React from 'react';
import { useTranslations } from 'next-intl';
import { Pencil, Wallet } from 'lucide-react';

import { Button } from '@finnit/ui/components/ui/button';

import { useNewEntry } from '@/components/new-entry/new-entry-context';
import { gql } from '@/lib/graphql/client';
import { cardPayTarget } from '@finnit/core/accounts/card-pay';
import {
  CARD_PERIODS_PAGE,
  CARD_PERIODS_QUERY,
  type CardPeriodsResult,
} from '@finnit/core/accounts/card-period';
import type { AccountSummary } from '@finnit/core/accounts/view';

/**
 * The account's main actions at the top of its detail: "Pagar tarjeta"
 * (credit cards: the cycle to pay, `cardPayTarget`, as a transfer to the
 * card) and "Editar" (every account but "Efectivo").
 */
export function AccountPrimaryActions({
  account,
  onEdit,
}: {
  account: AccountSummary;
  onEdit: () => void;
}) {
  const t = useTranslations();
  const openNewEntry = useNewEntry();
  const [paying, setPaying] = React.useState(false);
  const canPay = account.type === 'credit' && !account.archived;
  const canEdit = !account.defaultCash;
  if (!canPay && !canEdit) return null;

  async function pay() {
    setPaying(true);
    // Its cycles change with every payment: asked when paying.
    const draft = await gql<CardPeriodsResult>(CARD_PERIODS_QUERY, {
      accountId: account.id,
      first: CARD_PERIODS_PAGE,
      after: null,
    })
      .then(({ creditCardPeriods }) =>
        cardPayTarget(creditCardPeriods.edges.map((e) => e.node)),
      )
      .catch(() => null)
      .finally(() => setPaying(false));
    openNewEntry('transfer', {
      transfer: {
        toAccountId: account.id,
        ...(draft?.amount ? { amount: draft.amount } : {}),
      },
      ...(draft ? { cardDueDate: draft.dueDate } : {}),
    });
  }

  return (
    <div className="flex flex-wrap items-center gap-2">
      {canPay ? (
        <Button size="sm" disabled={paying} onClick={() => void pay()}>
          <Wallet aria-hidden />
          {t('cards.period.pay')}
        </Button>
      ) : null}
      {canEdit ? (
        <Button size="sm" variant="outline" onClick={onEdit}>
          <Pencil aria-hidden />
          {t('accounts.edit')}
        </Button>
      ) : null}
    </div>
  );
}
