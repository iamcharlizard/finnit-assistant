'use client';

import { useTranslations } from 'next-intl';

import { Button } from '@finnit/ui/components/ui/button';

/**
 * A card purchase in installments: whether an expense in the history is
 * the purchase, with a way to open it.
 */
export function CardPurchaseNote({
  transactionId,
  onOpen,
}: {
  transactionId: string | null | undefined;
  onOpen: (transactionId: string) => void;
}) {
  const td = useTranslations('debts.detail');
  return (
    <p className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-card bg-track/60 p-3 text-sm text-on-background">
      <span>
        {transactionId
          ? td('cardPurchase.linked')
          : td('cardPurchase.unlinked')}
      </span>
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
    </p>
  );
}
