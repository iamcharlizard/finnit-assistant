'use client';

import * as React from 'react';
import { useTranslations } from 'next-intl';
import { ChevronDown } from 'lucide-react';

import { Combobox } from '@finnit/ui/components/ui/combobox';
import { cn } from '@finnit/ui/lib/utils';

import type { PayableOption } from '@finnit/core/recurring/pay';

/**
 * "Avanzado" in a read movement's editor: "Es el pago de…", the scheduled
 * payment (a recurring expense's or a loan's) it pays, as in the expense
 * form. Saving the screenshot marks it paid with the movement.
 */
export function ScreenshotPaysField({
  value,
  options,
  onChange,
}: {
  value: string | null;
  options: PayableOption[];
  onChange: (option: PayableOption | null) => void;
}) {
  const t = useTranslations('newEntry.pays');
  const [open, setOpen] = React.useState(Boolean(value));
  const contentId = React.useId();
  const items = React.useMemo(
    () =>
      options.map((o) => ({
        value: o.occurrenceId,
        label: [
          o.label,
          o.amountLabel,
          o.paidWithoutExpense ? t('paidWithoutExpense') : null,
        ]
          .filter(Boolean)
          .join(' · '),
        ...(o.debtId ? { group: t('loan') } : {}),
      })),
    [options, t],
  );
  return (
    <div className="flex flex-col gap-2">
      <button
        type="button"
        aria-expanded={open}
        aria-controls={contentId}
        onClick={() => setOpen((v) => !v)}
        className="flex items-center gap-1 self-start rounded-md px-1 text-sm font-medium text-on-surface-variant outline-none hover:text-on-background focus-visible:ring-2 focus-visible:ring-ring"
      >
        <ChevronDown
          aria-hidden
          className={cn('size-4 transition-transform', !open && '-rotate-90')}
        />
        {t('advanced')}
      </button>
      {open ? (
        <div id={contentId} className="flex flex-col gap-1">
          <Combobox
            label={t('field')}
            options={items}
            value={value ?? undefined}
            onChange={(next) =>
              onChange(options.find((o) => o.occurrenceId === next) ?? null)
            }
            placeholder={t('placeholder')}
            clearable
          />
          <p className="px-1 text-xs text-on-surface-variant">{t('hint')}</p>
        </div>
      ) : null}
    </div>
  );
}
