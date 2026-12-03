'use client';

import { useLocale, useTranslations } from 'next-intl';
import { Plus, Trash2 } from 'lucide-react';

import { Button } from '@finnit/ui/components/ui/button';
import { Combobox } from '@finnit/ui/components/ui/combobox';
import { DatePicker } from '@finnit/ui/components/ui/date-picker';
import { MoneyInput } from '@finnit/ui/components/ui/money-input';

import {
  newHistoricalRow,
  type HistoricalRow,
} from '@finnit/core/debts/loan-form';
import type { DayKey } from '@finnit/core/finance/dates';
import type { PickerOption } from '@finnit/core/new-entry/options';
import {
  useLoanErrorText,
  type LoanSectionProps,
} from '../sections/loan-section-props';

/** A personal loan's payments made before registering it, one per row. */
export function HistoricalPayments({
  form,
  errors,
  update,
  accountItems,
  today,
}: LoanSectionProps & { accountItems: PickerOption[]; today: DayKey }) {
  const tf = useTranslations('debts.loan');
  const locale = useLocale();
  const errorText = useLoanErrorText();

  function updateRow(key: string, patch: Partial<HistoricalRow>) {
    update({
      historical: form.historical.map((row) =>
        row.key === key ? { ...row, ...patch } : row,
      ),
    });
  }

  return (
    <>
      {form.historical.length > 0 ? (
        <ul className="flex flex-col gap-3">
          {form.historical.map((row, index) => (
            <li
              key={row.key}
              className="grid items-end gap-2 sm:grid-cols-[1fr_1fr_1.4fr_auto]"
            >
              <MoneyInput
                label={tf('historicalAmount')}
                value={row.amount}
                onValueChange={(value) => updateRow(row.key, { amount: value })}
              />
              <DatePicker
                label={tf('historicalDate')}
                value={row.date || undefined}
                onChange={(day) => updateRow(row.key, { date: day ?? '' })}
                max={today}
                locale={locale}
                placeholder={tf('datePlaceholder')}
              />
              <Combobox
                label={tf('historicalAccount')}
                options={accountItems}
                value={row.accountId || undefined}
                onChange={(accountId) =>
                  updateRow(row.key, { accountId: accountId ?? '' })
                }
                placeholder={tf('historicalAccountPlaceholder')}
                searchPlaceholder={tf('accountSearch')}
                emptyText={tf('noResults')}
                clearable
              />
              <Button
                type="button"
                variant="ghost"
                size="icon"
                aria-label={tf('removeHistorical', { number: index + 1 })}
                onClick={() =>
                  update({
                    historical: form.historical.filter(
                      (r) => r.key !== row.key,
                    ),
                  })
                }
              >
                <Trash2 aria-hidden />
              </Button>
            </li>
          ))}
        </ul>
      ) : null}
      {errors.historical ? (
        <p role="alert" className="text-[13px] text-expense">
          {errorText(errors.historical)}
        </p>
      ) : null}
      <Button
        type="button"
        variant="outline"
        size="sm"
        className="self-start"
        onClick={() =>
          update({
            historical: [...form.historical, newHistoricalRow(today)],
          })
        }
      >
        <Plus aria-hidden /> {tf('addHistorical')}
      </Button>
    </>
  );
}
