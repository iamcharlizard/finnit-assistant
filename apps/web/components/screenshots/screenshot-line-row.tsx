'use client';

import { useTranslations } from 'next-intl';
import { CalendarCheck, Pencil } from 'lucide-react';

import { Badge } from '@finnit/ui/components/ui/badge';
import { Button } from '@finnit/ui/components/ui/button';
import { Checkbox } from '@finnit/ui/components/ui/checkbox';
import { cn } from '@finnit/ui/lib/utils';

import {
  checkFieldsOf,
  type ScreenshotRow,
} from '@finnit/core/screenshots/view';
import { CHECK_CLASS } from './check-class';

/**
 * One movement read from the screenshot: include it or not, edit it, and
 * the payment it pays (a proposed one can be undone).
 */
export function ScreenshotLineRow({
  row,
  busy,
  onToggle,
  onEdit,
  onUndoPayment,
}: {
  row: ScreenshotRow;
  busy: boolean;
  onToggle: (include: boolean) => void;
  onEdit: () => void;
  onUndoPayment: () => void;
}) {
  const t = useTranslations('screenshots.review');
  const tn = useTranslations('newEntry');
  const name = row.merchant || t('noName');
  const id = `shot-line-${row.id}`;
  return (
    <div
      className={cn(
        'flex items-start gap-3 rounded-xl border border-outline p-3',
        row.included && row.needsCheck && CHECK_CLASS,
        !row.included && 'opacity-70',
      )}
    >
      <Checkbox
        id={id}
        checked={row.included}
        disabled={busy}
        onCheckedChange={(checked) => onToggle(checked === true)}
        aria-label={t('include', { merchant: name })}
        className="mt-1"
      />
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        <div className="flex items-start justify-between gap-2">
          <label
            htmlFor={id}
            className="min-w-0 truncate text-sm font-medium text-on-background"
          >
            {name}
          </label>
          <span
            className={cn(
              'shrink-0 text-sm font-semibold tabular-nums',
              row.direction === 'in' ? 'text-income' : 'text-on-background',
            )}
          >
            {row.amount}
          </span>
        </div>
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-on-surface-variant">
          <span>{row.date}</span>
          {row.inProcess ? (
            <Badge variant="highlight">{t('inProcess')}</Badge>
          ) : null}
          {row.included && row.needsCheck ? (
            <Badge variant="outline">
              {t('checkWhat', {
                fields: checkFieldsOf(row)
                  .map((field) => t(`fields.${field}`))
                  .join(', '),
              })}
            </Badge>
          ) : null}
        </div>
        {row.payment ? (
          <p className="flex items-center gap-1.5 text-xs text-on-surface-variant">
            <CalendarCheck
              aria-hidden
              className="size-3.5 shrink-0 text-brand-ink"
            />
            <span className="min-w-0 truncate">
              {row.payment.suggested
                ? tn('paymentSuggested', { payment: row.payment.label })
                : tn(row.payment.loan ? 'pays.bandLoan' : 'pays.band', {
                    name: row.payment.label,
                  })}
            </span>
            {row.payment.suggested ? (
              <button
                type="button"
                disabled={busy}
                onClick={onUndoPayment}
                className="shrink-0 rounded-sm font-medium text-brand-ink outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50"
              >
                {tn('paymentSuggestedUndo')}
              </button>
            ) : null}
          </p>
        ) : null}
        {row.registered ? (
          <p className="text-xs text-on-surface-variant">
            {t('registered', {
              name: row.registered.name || t('noName'),
              date: row.registered.date,
            })}
          </p>
        ) : null}
      </div>
      <Button
        type="button"
        variant="ghost"
        size="icon-xs"
        disabled={busy}
        onClick={onEdit}
        aria-label={t('edit', { merchant: name })}
      >
        <Pencil aria-hidden />
      </Button>
    </div>
  );
}
