'use client';

import * as React from 'react';
import { useTranslations } from 'next-intl';

import { Combobox } from '@finnit/ui/components/ui/combobox';
import { cn } from '@finnit/ui/lib/utils';

import type { LenderPaymentView } from '@finnit/core/debts/lender-payment';

/**
 * "Aplicar lo que sobra a": the open items that can take the money left
 * over. When the user tried to save without one (`ask` changes), the
 * picker is highlighted, scrolled into view and focused.
 */
export function LenderReceiverField({
  id,
  view,
  receiverIds,
  receiverId,
  onChoose,
  ask,
  label,
}: {
  /** The picker's trigger id (focused when asked). */
  id: string;
  view: LenderPaymentView;
  receiverIds: ReadonlyArray<string>;
  receiverId: string | null;
  onChoose: (id: string) => void;
  /** Bumped on each save attempt without a receiver; 0 = never asked. */
  ask: number;
  label?: string;
}) {
  const tp = useTranslations('debts.lenderPayment');
  const tf = useTranslations('debts.payment');
  const options = React.useMemo(() => {
    const ids = new Set(receiverIds);
    return view.items
      .filter((item) => ids.has(item.id))
      .map((item) => ({
        value: item.id,
        label: [item.dateLabel, item.concept, item.dueLabel].join(' · '),
      }));
  }, [view, receiverIds]);
  const asked = ask > 0 && !receiverId;

  React.useEffect(() => {
    if (ask === 0) return;
    const trigger = document.getElementById(id);
    trigger?.scrollIntoView({ block: 'center', behavior: 'smooth' });
    trigger?.focus({ preventScroll: true });
  }, [ask, id]);

  if (options.length === 0) return null;
  return (
    <div
      className={cn(
        'rounded-input transition-shadow',
        asked && 'ring-2 ring-expense/40 ring-offset-2 ring-offset-popover',
      )}
    >
      <Combobox
        id={id}
        label={label ?? tp('receiver')}
        options={options}
        value={receiverId ?? undefined}
        onChange={(value) => value && onChoose(value)}
        placeholder={tp('receiverPlaceholder')}
        searchPlaceholder={tp('receiverPlaceholder')}
        emptyText={tf('noResults')}
        error={asked ? tp('errors.needsReceiver') : undefined}
      />
    </div>
  );
}
