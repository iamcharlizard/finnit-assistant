'use client';

import { useTranslations } from 'next-intl';
import { CalendarCheck } from 'lucide-react';

import { Button } from '@finnit/ui/components/ui/button';

import type { PayableOption } from '@finnit/core/recurring/pay';

/**
 * After saving an expense that looks like a pending payment: "¿Es el pago
 * de Netflix?". Yes links it; no just closes.
 */
export function MatchAsk({
  option,
  busy,
  error,
  onAnswer,
}: {
  option: PayableOption;
  busy: boolean;
  error: string | null;
  onAnswer: (link: boolean) => void;
}) {
  const t = useTranslations('newEntry.matchAsk');
  return (
    <div className="flex flex-col gap-4">
      <p className="flex items-start gap-3 rounded-card bg-brand/10 p-4 text-sm">
        <CalendarCheck aria-hidden className="size-5 shrink-0 text-brand-ink" />
        {t('description', {
          name: option.name,
          date: option.dateLabel,
          amount: option.amountLabel,
        })}
      </p>
      {error ? (
        <p role="alert" className="text-sm text-expense">
          {error}
        </p>
      ) : null}
      <div className="flex flex-col gap-2">
        <Button type="button" disabled={busy} onClick={() => onAnswer(true)}>
          {t('yes')}
        </Button>
        <Button
          type="button"
          variant="outline"
          disabled={busy}
          onClick={() => onAnswer(false)}
        >
          {t('no')}
        </Button>
      </div>
    </div>
  );
}
