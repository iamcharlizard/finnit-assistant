'use client';

import { useLocale, useTranslations } from 'next-intl';

import { DatePicker } from '@finnit/ui/components/ui/date-picker';
import { NumberInput } from '@finnit/ui/components/ui/number-input';

import { useLocalizer } from '@/lib/i18n/client';
import { RECURRING_FREQUENCIES } from '@finnit/core/recurring/types';

import { SelectField } from '../select-field';
import type { ExpenseFieldsProps } from './field-props';

/** How often it repeats and from (until) when. */
export function ScheduleFields({
  form,
  errors,
  update,
  errorText,
}: ExpenseFieldsProps) {
  const { t } = useLocalizer();
  const tf = useTranslations('recurring.form');
  const locale = useLocale();
  return (
    <>
      <div className="grid gap-4 sm:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        <SelectField
          label={tf('frequency')}
          value={form.frequency}
          options={RECURRING_FREQUENCIES.map((frequency) => ({
            value: frequency,
            label: t(`recurring.frequencies.${frequency}`),
          }))}
          onChange={(frequency) => update({ frequency })}
        />
        <div className="flex flex-col gap-1">
          <NumberInput
            label={tf('interval')}
            value={form.interval}
            maxDigits={2}
            onValueChange={(value) => update({ interval: value })}
            error={errorText(errors.interval)}
          />
          <p className="px-1 text-xs text-on-surface-variant">
            {tf('intervalHint')}
          </p>
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <div className="flex flex-col gap-1">
          <DatePicker
            label={tf('startDate')}
            value={form.startDate || undefined}
            onChange={(day) => update({ startDate: day ?? '' })}
            locale={locale}
            placeholder={tf('datePlaceholder')}
            required
            error={errorText(errors.startDate)}
          />
          <p className="px-1 text-xs text-on-surface-variant">
            {tf('startDateHint')}
          </p>
        </div>
        <div className="flex flex-col gap-1">
          <DatePicker
            label={tf('endDate')}
            value={form.endDate || undefined}
            onChange={(day) => update({ endDate: day ?? '' })}
            min={form.startDate || undefined}
            locale={locale}
            placeholder={tf('endDatePlaceholder')}
            error={errorText(errors.endDate)}
          />
          {form.endDate ? (
            <button
              type="button"
              onClick={() => update({ endDate: '' })}
              className="self-start px-1 text-xs font-medium text-income hover:underline"
            >
              {tf('clearEndDate')}
            </button>
          ) : null}
        </div>
      </div>
    </>
  );
}
