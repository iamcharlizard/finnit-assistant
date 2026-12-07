'use client';

import * as React from 'react';
import { useTranslations } from 'next-intl';
import { AlertTriangle, Info } from 'lucide-react';

import { Combobox } from '@finnit/ui/components/ui/combobox';
import { cn } from '@finnit/ui/lib/utils';

import type { LenderPaymentState } from '../use-lender-payment';

/**
 * Under the list: "Cubre $X", what happens with the difference (abono,
 * shortfall, more than owed) and, when money is left over, "¿A qué pago lo
 * aplicamos?" with the payments that can receive it.
 */
export function LenderPaymentSummary({ state }: { state: LenderPaymentState }) {
  const tp = useTranslations('debts.lenderPayment');
  const tf = useTranslations('debts.payment');
  const { view, preview, receiverId } = state;
  const options = React.useMemo(() => {
    if (!view || !preview) return [];
    const ids = new Set(preview.receiverIds);
    return view.items
      .filter((item) => ids.has(item.id))
      .map((item) => ({
        value: item.id,
        label: [item.dateLabel, item.concept, item.dueLabel].join(' · '),
      }));
  }, [view, preview]);
  if (!view || !preview) return null;
  const warning = preview.error !== null && preview.error !== 'amountRequired';
  const asksReceiver = preview.needsReceiver || receiverId !== null;

  return (
    <div className="flex flex-col gap-2">
      {preview.mode === 'items' ? (
        <p className="px-1 text-xs text-on-surface-variant tabular-nums">
          {preview.coversLabel}
        </p>
      ) : null}
      {preview.note ? (
        <p
          aria-live="polite"
          className={cn(
            'flex items-start gap-2 rounded-input p-3 text-xs',
            warning
              ? 'bg-highlight/10 text-on-background'
              : 'bg-track/60 text-on-background',
          )}
        >
          {warning ? (
            <AlertTriangle aria-hidden className="size-4 shrink-0" />
          ) : (
            <Info aria-hidden className="size-4 shrink-0" />
          )}
          {preview.note}
        </p>
      ) : null}
      {asksReceiver && options.length > 0 ? (
        <Combobox
          label={tp('receiver')}
          options={options}
          value={receiverId ?? undefined}
          onChange={(id) => id && state.chooseReceiver(id)}
          placeholder={tp('receiverPlaceholder')}
          searchPlaceholder={tp('receiverPlaceholder')}
          emptyText={tf('noResults')}
        />
      ) : null}
    </div>
  );
}
