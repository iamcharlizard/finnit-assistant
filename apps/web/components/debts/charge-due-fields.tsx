'use client';

import * as React from 'react';
import { useTranslations } from 'next-intl';

import { DatePicker } from '@finnit/ui/components/ui/date-picker';
import { NumberInput } from '@finnit/ui/components/ui/number-input';
import {
  ToggleGroup,
  ToggleGroupItem,
} from '@finnit/ui/components/ui/toggle-group';

import { SelectField } from '@/components/recurring/select-field';
import {
  chargeWhenChoices,
  type ChargeDueField,
  type ChargeDueFields as DueFields,
  type ChargeWhen,
} from '@finnit/core/debts/charge-due';
import type { LendingMethod } from '@finnit/core/debts/types';
import {
  formatMonthParam,
  isDayKey,
  monthLabel,
  monthOf,
  parseMonthParam,
  shiftMonth,
  fullDate,
  todayKey,
  type DayKey,
} from '@finnit/core/finance/dates';
import { DEFAULT_CURRENCY, formatMoney } from '@finnit/core/finance/money';
import { useLocalizer } from '@/lib/i18n/client';

/** How many months the first installment's month can be picked from. */
const MONTH_CHOICES = 24;

/**
 * "¿Cuándo hay que pagarlo?" for a personal loan's amount: without a
 * deadline, on a date (the lender card's max payment date when lent with
 * their card), or at months on the card's payment day from a first month
 * (lender's credit card only). At months `children` holds the installments
 * and interest fields; the due dates (`dates`) are previewed below.
 */
export function ChargeDueFields({
  value,
  method,
  startDate,
  errors,
  onChange,
  dates,
  installmentAmount,
  children,
}: {
  value: DueFields;
  method: LendingMethod | '';
  /** When the money was lent (the deadline can't be earlier). */
  startDate: DayKey;
  errors: Partial<Record<ChargeDueField, string | undefined>>;
  onChange: (patch: Partial<DueFields>) => void;
  /** The due dates it gives ('YYYY-MM-DD'). */
  dates: DayKey[];
  /** At months: each installment's amount, for the preview. */
  installmentAmount: number | null;
  children?: React.ReactNode;
}) {
  const { locale } = useLocalizer();
  const tc = useTranslations('debts.chargeDue');
  const choices = chargeWhenChoices(method);
  const card = method === 'credit_card';
  const labelId = React.useId();
  const firstMonth = value.firstMonth;
  const months = React.useMemo(() => {
    const from = monthOf(isDayKey(startDate) ? startDate : todayKey());
    const list = Array.from({ length: MONTH_CHOICES }, (_, i) => {
      const month = shiftMonth(from, i);
      return {
        value: formatMonthParam(month),
        label: monthLabel(month, locale),
      };
    });
    // A stored first month outside the list (an older amount) stays shown.
    if (firstMonth && !list.some((m) => m.value === firstMonth)) {
      const month = parseMonthParam(firstMonth, from);
      list.unshift({ value: firstMonth, label: monthLabel(month, locale) });
    }
    return list;
  }, [startDate, firstMonth, locale]);
  const money = (n: number) => formatMoney(n, DEFAULT_CURRENCY, locale);

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-col gap-1.5">
        <span id={labelId} className="px-1 text-sm font-medium">
          {tc('label')}
        </span>
        <ToggleGroup
          type="single"
          value={value.when}
          onValueChange={(when) =>
            when && onChange({ when: when as ChargeWhen })
          }
          aria-labelledby={labelId}
          className="flex-wrap"
        >
          {choices.map((when) => (
            <ToggleGroupItem key={when} value={when}>
              {tc(when)}
            </ToggleGroupItem>
          ))}
        </ToggleGroup>
        {errors.when ? (
          <p role="alert" className="px-1 text-[13px] text-expense">
            {errors.when}
          </p>
        ) : value.when !== 'months' ? (
          <p className="px-1 text-xs text-on-surface-variant">
            {tc(value.when === 'none' ? 'noneHint' : 'dateHint')}
          </p>
        ) : null}
      </div>

      {value.when === 'date' ? (
        <DatePicker
          label={tc(card ? 'cardDueDate' : 'dueDate')}
          value={value.dueDate || undefined}
          onChange={(day) => onChange({ dueDate: day ?? '' })}
          min={isDayKey(startDate) ? startDate : undefined}
          locale={locale}
          placeholder={tc(card ? 'cardDueDate' : 'dueDate')}
          required
          error={errors.dueDate}
        />
      ) : null}

      {value.when === 'months' ? (
        <>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="flex flex-col gap-1">
              <NumberInput
                maxDigits={2}
                label={tc('paymentDay')}
                placeholder={tc('paymentDayPlaceholder')}
                value={value.paymentDay}
                onValueChange={(paymentDay) => onChange({ paymentDay })}
                error={errors.paymentDay}
              />
              <p className="px-1 text-xs text-on-surface-variant">
                {tc('paymentDayHint')}
              </p>
            </div>
            <div className="flex flex-col gap-1">
              <SelectField
                label={tc('firstMonth')}
                value={value.firstMonth}
                options={months}
                onChange={(firstMonth) => onChange({ firstMonth })}
              />
              {errors.firstMonth ? (
                <p role="alert" className="px-1 text-[13px] text-expense">
                  {errors.firstMonth}
                </p>
              ) : null}
            </div>
          </div>
          {children}
          {dates.length > 0 && installmentAmount !== null ? (
            <p
              aria-live="polite"
              className="rounded-input bg-income/10 p-3 text-sm text-on-background"
            >
              {tc('monthsPreview', {
                count: dates.length,
                amount: money(installmentAmount),
                first: fullDate(dates[0]!, locale),
                last: fullDate(dates[dates.length - 1]!, locale),
              })}
            </p>
          ) : null}
        </>
      ) : null}
    </div>
  );
}
