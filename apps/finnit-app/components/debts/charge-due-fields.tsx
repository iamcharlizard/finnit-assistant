import * as React from 'react';
import { useTranslations } from 'use-intl';

import { chargeWhenChoices, type ChargeDueField, type ChargeDueFields as DueFields } from '@finnit/core/debts/charge-due';
import type { LendingMethod } from '@finnit/core/debts/types';
import { isDayKey, monthLabel, shortDate, todayKey, type DayKey } from '@finnit/core/finance/dates';
import { DEFAULT_CURRENCY, formatMoney } from '@finnit/core/finance/money';
import type { Locale } from '@finnit/core/i18n/locales';
import { TwView } from '@finnit/ui-native/lib/tw';
import { DatePicker } from '@finnit/ui-native/components/ui/date-picker';
import { NumberInput } from '@finnit/ui-native/components/ui/number-input';
import { Select } from '@finnit/ui-native/components/ui/select';
import { Text } from '@finnit/ui-native/components/ui/text';
import { ToggleGroup } from '@finnit/ui-native/components/ui/toggle-group';

import { useLocalizer } from '@/lib/i18n/i18n-provider';

/** Months offered as the first one: from the month it was lent, three years ahead. */
const MONTHS_AHEAD = 36;

function monthOptions(from: DayKey, current: string, locale: Locale) {
  const start = { year: Number(from.slice(0, 4)), month: Number(from.slice(5, 7)) };
  const keys: string[] = [];
  for (let i = 0; i <= MONTHS_AHEAD; i++) {
    const index = start.month - 1 + i;
    const year = start.year + Math.floor(index / 12);
    keys.push(`${year}-${String((index % 12) + 1).padStart(2, '0')}`);
  }
  if (/^\d{4}-\d{2}$/.test(current) && !keys.includes(current)) keys.unshift(current);
  return keys.map((key) => ({
    value: key,
    label: monthLabel({ year: Number(key.slice(0, 4)), month: Number(key.slice(5, 7)) }, locale),
  }));
}

/**
 * "¿Cuándo hay que pagarlo?" for a personal loan's amount: without a
 * deadline, on a date (the lender card's max payment date when lent with
 * their card) or at months (their card only: payment day and first month;
 * the installments and interest stay with the parent form).
 */
export function ChargeDueFields({
  fields,
  method,
  from,
  onChange,
  errors,
}: {
  fields: DueFields;
  method: LendingMethod | '';
  /** When it was lent ('' = unknown): the first month offered. */
  from: string;
  onChange: (patch: Partial<DueFields>) => void;
  errors: Partial<Record<ChargeDueField, string | undefined>>;
}) {
  const td = useTranslations('debts.chargeDue');
  const { t, locale } = useLocalizer();
  const choices = chargeWhenChoices(method);
  const start = isDayKey(from) ? from : todayKey();
  const months = React.useMemo(() => monthOptions(start, fields.firstMonth, locale), [start, fields.firstMonth, locale]);

  return (
    <TwView className="gap-3">
      <TwView className="gap-1">
        <Text weight="medium" className="px-1 text-sm">
          {td('label')}
        </Text>
        <ToggleGroup
          accessibilityLabel={td('label')}
          options={choices.map((when) => ({ value: when, label: td(when) }))}
          value={fields.when}
          onValueChange={(when) => onChange({ when })}
        />
        {errors.when ? (
          <Text accessibilityRole="alert" className="px-1 text-[13px] text-expense">
            {errors.when}
          </Text>
        ) : null}
        {fields.when === 'none' ? <Text className="px-1 text-xs text-on-surface-variant">{td('noneHint')}</Text> : null}
      </TwView>
      {fields.when === 'date' ? (
        <TwView className="gap-1">
          <DatePicker
            label={td(method === 'credit_card' ? 'cardDueDate' : 'dueDate')}
            value={isDayKey(fields.dueDate) ? fields.dueDate : undefined}
            onChange={(day) => onChange({ dueDate: day ?? '' })}
            min={isDayKey(from) ? from : undefined}
            locale={locale}
            error={errors.dueDate}
            closeLabel={t('common.close')}
          />
          <Text className="px-1 text-xs text-on-surface-variant">{td('dateHint')}</Text>
        </TwView>
      ) : null}
      {fields.when === 'months' ? (
        <>
          <TwView className="gap-1">
            <NumberInput
              maxDigits={2}
              label={td('paymentDay')}
              placeholder={td('paymentDayPlaceholder')}
              value={fields.paymentDay}
              onValueChange={(paymentDay) => onChange({ paymentDay })}
              error={errors.paymentDay}
            />
            <Text className="px-1 text-xs text-on-surface-variant">{td('paymentDayHint')}</Text>
          </TwView>
          <Select
            label={td('firstMonth')}
            title={td('firstMonth')}
            options={months}
            value={fields.firstMonth || null}
            onValueChange={(firstMonth) => onChange({ firstMonth })}
            error={errors.firstMonth}
            closeLabel={t('common.close')}
          />
        </>
      ) : null}
    </TwView>
  );
}

/** "6 pagos de $1,000.00: del 2 ene al 2 jun" under the months' fields. */
export function ChargeDuePreview({ dates, amount }: { dates: DayKey[]; amount: number | null }) {
  const td = useTranslations('debts.chargeDue');
  const { locale } = useLocalizer();
  if (dates.length === 0 || amount === null) return null;
  return (
    <Text accessibilityLiveRegion="polite" className="rounded-input bg-income-10 p-3 text-sm">
      {td('monthsPreview', {
        count: dates.length,
        amount: formatMoney(amount, DEFAULT_CURRENCY, locale),
        first: shortDate(dates[0]!, locale),
        last: shortDate(dates[dates.length - 1]!, locale),
      })}
    </Text>
  );
}
