'use client';

import { useTranslations } from 'next-intl';
import { Pencil } from 'lucide-react';

import { Badge } from '@finnit/ui/components/ui/badge';
import { Button } from '@finnit/ui/components/ui/button';
import { Checkbox } from '@finnit/ui/components/ui/checkbox';
import { cn } from '@finnit/ui/lib/utils';

import type { ScreenshotRow } from '@finnit/core/screenshots/view';
import { CHECK_CLASS } from './check-class';

/** One movement read from the screenshot: include it or not, and edit it. */
export function ScreenshotLineRow({
  row,
  busy,
  onToggle,
  onEdit,
}: {
  row: ScreenshotRow;
  busy: boolean;
  onToggle: (include: boolean) => void;
  onEdit: () => void;
}) {
  const t = useTranslations('screenshots.review');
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
            <Badge variant="outline">{t('check')}</Badge>
          ) : null}
        </div>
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
