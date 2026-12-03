'use client';

import * as React from 'react';
import { useLocale, useTranslations } from 'next-intl';

import { DatePicker } from '@finnit/ui/components/ui/date-picker';
import { MoneyInput } from '@finnit/ui/components/ui/money-input';
import { Pager } from '@finnit/ui/components/ui/pager';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@finnit/ui/components/ui/select';

import {
  SCHEDULE_PAGE,
  cardTermsOf,
  cutoffsFrom,
  dueDateAfter,
  schedulePage,
  type CardInstallmentErrorCode,
  type CardInstallmentErrors,
  type CardInstallmentForm,
  type ScheduleRow,
} from '@finnit/core/debts/card-installments';
import { shortDate, type DayKey } from '@finnit/core/finance/dates';
import type { ApiAccount } from '@finnit/core/finance/types';
import { useLocalizer } from '@/lib/i18n/client';

/**
 * The installments the card bills, a page at a time: each one's cut-off
 * (picked among the card's, shown with the day its statement is paid) or
 * date when the card has no terms, and its amount.
 */
export function CardInstallmentSchedule({
  form,
  errors,
  update,
  updateRow,
  rows,
  page,
  onPage,
  card,
  currency,
}: {
  form: CardInstallmentForm;
  errors: CardInstallmentErrors;
  update: (patch: Partial<CardInstallmentForm>) => void;
  updateRow: (index: number, patch: Partial<ScheduleRow>) => void;
  rows: ScheduleRow[];
  /** Kept by the parent, so it survives the list hiding for a moment. */
  page: number;
  onPage: (page: number) => void;
  card: ApiAccount | undefined;
  currency: string;
}) {
  const { t } = useLocalizer();
  const tf = useTranslations('debts.cardInstallments');
  const locale = useLocale();
  const shown = schedulePage(rows, page);
  const terms = cardTermsOf(card);
  const errorText = (code: CardInstallmentErrorCode | undefined) =>
    code ? t(`debts.cardInstallmentValidation.${code}`) : undefined;
  // With the card's terms each installment is picked by its cut-off, shown
  // with the day that statement is paid.
  const cutoffs = React.useMemo(
    () =>
      terms && form.purchaseDate
        ? cutoffsFrom(form.purchaseDate, rows.length + 12, terms)
        : null,
    [terms, rows, form.purchaseDate],
  );
  const cutoffLabel = (cut: DayKey) => {
    const due = terms ? dueDateAfter(cut, terms) : null;
    return due
      ? tf('scheduleCutoff', {
          cut: shortDate(cut, locale),
          due: shortDate(due, locale),
        })
      : shortDate(cut, locale);
  };

  return (
    <section
      aria-labelledby="card-installments-schedule"
      className="flex flex-col gap-3 rounded-card border border-outline p-4"
    >
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h3
          id="card-installments-schedule"
          className="text-sm font-bold text-on-background"
        >
          {tf('scheduleTitle')}
        </h3>
        {form.schedule ? (
          <button
            type="button"
            onClick={() => update({ schedule: null })}
            className="text-xs font-medium text-income hover:underline"
          >
            {tf('scheduleReset')}
          </button>
        ) : null}
      </div>
      <p className="text-xs text-on-surface-variant">
        {tf(terms ? 'scheduleHint' : 'scheduleHintNoTerms')}
      </p>
      <ol className="flex flex-col gap-2">
        {shown.rows.map((row, i) => {
          const index = shown.start + i;
          const number = index + 1;
          return (
            <li
              key={index}
              className="grid items-center gap-2 sm:grid-cols-[4.5rem_1fr_1fr]"
            >
              <span className="text-xs font-medium text-on-surface-variant">
                {tf('scheduleNumber', { number, total: rows.length })}
              </span>
              {cutoffs ? (
                <Select
                  value={row.day}
                  onValueChange={(day) => updateRow(index, { day })}
                >
                  <SelectTrigger
                    aria-label={tf('scheduleCutoffLabel', { number })}
                  >
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {(cutoffs.includes(row.day)
                      ? cutoffs
                      : [row.day, ...cutoffs]
                    ).map((cut) => (
                      <SelectItem key={cut} value={cut}>
                        {cutoffLabel(cut)}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              ) : (
                <DatePicker
                  aria-label={tf('scheduleDate', { number })}
                  value={row.day}
                  onChange={(day) => day && updateRow(index, { day })}
                  min={form.purchaseDate || undefined}
                  locale={locale}
                />
              )}
              <MoneyInput
                aria-label={tf('scheduleAmount', { number })}
                value={row.amount}
                currency={currency}
                onValueChange={(amount) => updateRow(index, { amount })}
              />
            </li>
          );
        })}
      </ol>
      {shown.pages > 1 ? (
        <Pager
          label={tf('schedulePage', {
            from: shown.start + 1,
            to: shown.start + shown.rows.length,
            total: rows.length,
          })}
          previousLabel={tf('schedulePrevious')}
          nextLabel={tf('scheduleNext')}
          canPrevious={shown.start > 0}
          canNext={shown.start + shown.rows.length < rows.length}
          onPrevious={() =>
            onPage(Math.max(0, shown.start / SCHEDULE_PAGE - 1))
          }
          onNext={() => onPage(shown.start / SCHEDULE_PAGE + 1)}
        />
      ) : null}
      {errors.schedule ? (
        <p role="alert" className="text-[13px] text-expense">
          {errorText(errors.schedule)}
        </p>
      ) : null}
    </section>
  );
}
