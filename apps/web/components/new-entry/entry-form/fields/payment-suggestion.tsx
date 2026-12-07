'use client';

import { useTranslations } from 'next-intl';
import { CalendarCheck } from 'lucide-react';

import { Button } from '@finnit/ui/components/ui/button';
import type { PayableOption } from '@finnit/core/recurring/pay';

/**
 * "Parece el pago de Netflix · 9 dic" under the name: the scheduled payment
 * the form picked in "Es el pago de…" by itself, with a way to undo it.
 */
export function PaymentSuggestion({
  option,
  onUndo,
}: {
  option: PayableOption;
  onUndo: () => void;
}) {
  const t = useTranslations('newEntry');
  return (
    <div className="flex items-center gap-2 text-xs text-on-surface-variant">
      <CalendarCheck aria-hidden className="size-3.5 shrink-0 text-brand-ink" />
      <span className="min-w-0 flex-1">
        {t('paymentSuggested', { payment: option.label })}
      </span>
      <Button
        type="button"
        variant="link"
        size="sm"
        className="h-auto min-h-0 p-0 text-xs"
        onClick={onUndo}
      >
        {t('paymentSuggestedUndo')}
      </Button>
    </div>
  );
}
