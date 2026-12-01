'use client';

import * as React from 'react';
import { useTranslations } from 'next-intl';
import { CalendarCheck, ChevronDown } from 'lucide-react';

import { Combobox } from '@finnit/ui/components/ui/combobox';
import { cn } from '@finnit/ui/lib/utils';

import type { EntryDraft } from '@finnit/core/new-entry/form';
import {
  prefillForPayment,
  type PayableOption,
} from '@finnit/core/recurring/pay';

/** "Pago de Netflix · 12 dic": what the expense is paying, above the form. */
export function PaysBand({ option }: { option: PayableOption }) {
  const t = useTranslations('newEntry.pays');
  return (
    <div className="flex flex-col gap-1 rounded-input bg-brand/10 p-3">
      <p className="flex items-center gap-2 text-sm font-medium">
        <CalendarCheck aria-hidden className="size-4 text-brand-ink" />
        {t(option.debtId ? 'bandLoan' : 'band', { name: option.label })}
      </p>
      {option.debtId ? (
        <p className="text-xs text-on-surface-variant">{t('loanNote')}</p>
      ) : null}
    </div>
  );
}

/**
 * "Avanzado" in the expense form: "Es el pago de…", the scheduled payment
 * (a recurring expense's or a loan's) this expense pays. Picking one fills
 * what is still empty with it; saving marks it paid with the expense.
 * Coming from a payment ("Registrar el gasto") it is fixed.
 */
export function PaysField({
  draft,
  onChange,
  options,
  locked,
}: {
  draft: EntryDraft;
  onChange: (draft: EntryDraft) => void;
  options: PayableOption[];
  locked: boolean;
}) {
  const t = useTranslations('newEntry.pays');
  const [open, setOpen] = React.useState(Boolean(draft.pays));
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
            value={draft.pays ?? undefined}
            onChange={(value) => {
              const option = options.find((o) => o.occurrenceId === value);
              onChange(
                option
                  ? prefillForPayment(option, draft)
                  : { ...draft, pays: null },
              );
            }}
            placeholder={t('placeholder')}
            clearable
            disabled={locked}
          />
          <p className="px-1 text-xs text-on-surface-variant">
            {locked ? t('locked') : t('hint')}
          </p>
        </div>
      ) : null}
    </div>
  );
}
