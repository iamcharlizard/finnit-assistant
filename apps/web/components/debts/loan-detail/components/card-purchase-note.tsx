'use client';

import { useTranslations } from 'next-intl';

import { Button } from '@finnit/ui/components/ui/button';

import type { CardPurchaseView } from '@finnit/core/debts/detail-view';

/**
 * A card purchase in installments: how its installments are charged (the
 * whole purchase linked, the bank returned it when it moved to
 * installments, or each installment on its own) and a way to open the
 * purchase's expense and, when the bank returned it, that credit.
 */
export function CardPurchaseNote({
  purchase,
  onOpen,
}: {
  purchase: CardPurchaseView;
  onOpen: (transactionId: string) => void;
}) {
  const td = useTranslations('debts.detail');
  const transactionId = purchase.purchaseTransactionId;
  const reversalId = purchase.reversalTransactionId;
  return (
    <p className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-card bg-track/60 p-3 text-sm text-on-background">
      <span>{purchase.note}</span>
      {transactionId ? (
        <Button
          type="button"
          size="sm"
          variant="ghost"
          onClick={() => onOpen(transactionId)}
        >
          {td('cardPurchase.open')}
        </Button>
      ) : null}
      {reversalId ? (
        <Button
          type="button"
          size="sm"
          variant="ghost"
          onClick={() => onOpen(reversalId)}
        >
          {td('cardPurchase.openReversal')}
        </Button>
      ) : null}
    </p>
  );
}
