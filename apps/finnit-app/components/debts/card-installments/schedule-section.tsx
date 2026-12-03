import * as React from 'react';
import { useTranslations } from 'use-intl';
import { ChevronLeft, ChevronRight } from 'lucide-react-native';

import {
  SCHEDULE_PAGE,
  cutoffsFrom,
  dueDateAfter,
  schedulePage,
  type CardCutTerms,
  type ScheduleRow,
} from '@finnit/core/debts/card-installments';
import { shortDate, type DayKey } from '@finnit/core/finance/dates';
import { TwView } from '@finnit/ui-native/lib/tw';
import { Button } from '@finnit/ui-native/components/ui/button';
import { DatePicker } from '@finnit/ui-native/components/ui/date-picker';
import { MoneyInput } from '@finnit/ui-native/components/ui/money-input';
import { Select } from '@finnit/ui-native/components/ui/select';
import { Text } from '@finnit/ui-native/components/ui/text';

import { TextLink } from '@/components/finance/text-link';
import { useLocalizer } from '@/lib/i18n/i18n-provider';
import type { CardInstallmentSectionProps } from './types';

/**
 * The installments one by one, a page at a time: each one's day (by the
 * card's cut-off when it has terms) and amount, editable.
 */
export function CardScheduleSection({
  form,
  errors,
  update,
  errorText,
  currency,
  rows,
  terms,
  updateRow,
}: CardInstallmentSectionProps & {
  rows: ScheduleRow[];
  terms: CardCutTerms | null;
  updateRow: (index: number, patch: Partial<ScheduleRow>) => void;
}) {
  const { t, locale } = useLocalizer();
  const tf = useTranslations('debts.cardInstallments');
  const [page, setPage] = React.useState(0);
  const shown = schedulePage(rows, page);
  const current = shown.start / SCHEDULE_PAGE;
  const hasTerms = Boolean(terms);
  // With the card's terms each installment is picked by its cut-off, shown
  // with the day that statement is paid.
  const cutoffs = terms && form.purchaseDate ? cutoffsFrom(form.purchaseDate, rows.length + 12, terms) : null;
  const cutoffLabel = (cut: DayKey) => {
    const due = terms ? dueDateAfter(cut, terms) : null;
    return due ? tf('scheduleCutoff', { cut: shortDate(cut, locale), due: shortDate(due, locale) }) : shortDate(cut, locale);
  };

  return (
    <TwView className="gap-3 rounded-3xl border border-outline p-4">
      <TwView className="flex-row items-center justify-between gap-2">
        <Text weight="bold" className="text-sm">
          {tf('scheduleTitle')}
        </Text>
        {form.schedule ? <TextLink label={tf('scheduleReset')} onPress={() => update({ schedule: null })} /> : null}
      </TwView>
      <Text className="text-xs text-on-surface-variant">{tf(hasTerms ? 'scheduleHint' : 'scheduleHintNoTerms')}</Text>
      {shown.rows.map((row, i) => {
        const index = shown.start + i;
        const number = index + 1;
        return (
          <TwView key={index} className="gap-2 rounded-2xl bg-track p-3">
            <Text weight="medium" className="text-xs text-on-surface-variant">
              {tf('scheduleNumber', { number, total: rows.length })}
            </Text>
            {cutoffs ? (
              <Select
                label={tf('scheduleCutoffLabel', { number })}
                options={(cutoffs.includes(row.day) ? cutoffs : [row.day, ...cutoffs]).map((cut) => ({ value: cut, label: cutoffLabel(cut) }))}
                value={row.day}
                onValueChange={(day) => updateRow(index, { day })}
                closeLabel={t('common.close')}
              />
            ) : (
              <DatePicker
                label={tf('scheduleDate', { number })}
                value={row.day}
                onChange={(day) => day && updateRow(index, { day })}
                min={form.purchaseDate || undefined}
                locale={locale}
                closeLabel={t('common.close')}
              />
            )}
            <MoneyInput
              label={tf('scheduleAmount', { number })}
              value={row.amount}
              currency={currency}
              onValueChange={(amount) => updateRow(index, { amount })}
            />
          </TwView>
        );
      })}
      {shown.pages > 1 ? (
        <TwView className="flex-row items-center justify-between gap-2">
          <Button
            variant="ghost"
            size="sm"
            icon={ChevronLeft}
            label={tf('schedulePrevious')}
            disabled={current === 0}
            onPress={() => setPage(current - 1)}
          />
          <Text className="text-xs text-on-surface-variant">
            {tf('schedulePage', { from: shown.start + 1, to: shown.start + shown.rows.length, total: rows.length })}
          </Text>
          <Button
            variant="ghost"
            size="sm"
            icon={ChevronRight}
            label={tf('scheduleNext')}
            disabled={current >= shown.pages - 1}
            onPress={() => setPage(current + 1)}
          />
        </TwView>
      ) : null}
      {errors.schedule ? <Text className="text-[13px] text-expense">{errorText(errors.schedule)}</Text> : null}
    </TwView>
  );
}
