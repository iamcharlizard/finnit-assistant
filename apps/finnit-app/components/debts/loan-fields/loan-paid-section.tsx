import { useTranslations } from 'use-intl';
import { Plus, Trash2 } from 'lucide-react-native';

import { isFixedTerm, newHistoricalRow, type HistoricalRow } from '@finnit/core/debts/loan-form';
import type { DayKey } from '@finnit/core/finance/dates';
import { TwPressable, TwView } from '@finnit/ui-native/lib/tw';
import { Button } from '@finnit/ui-native/components/ui/button';
import { DatePicker } from '@finnit/ui-native/components/ui/date-picker';
import { Icon } from '@finnit/ui-native/components/ui/icon';
import { MoneyInput } from '@finnit/ui-native/components/ui/money-input';
import { NumberInput } from '@finnit/ui-native/components/ui/number-input';
import { Select } from '@finnit/ui-native/components/ui/select';
import { Text } from '@finnit/ui-native/components/ui/text';

import { useLocalizer } from '@/lib/i18n/i18n-provider';
import type { LoanSectionProps } from './types';

/**
 * Payments already made: how many installments of a fixed-term loan, or
 * each historical payment (amount, date, account) of a personal one.
 */
export function LoanPaidSection({
  form,
  errors,
  update,
  errorText,
  accountItems,
  today,
}: LoanSectionProps & {
  accountItems: { value: string; label: string }[];
  today: DayKey;
}) {
  const { t, locale } = useLocalizer();
  const tf = useTranslations('debts.loan');

  function updateRow(key: string, patch: Partial<HistoricalRow>) {
    update({
      historical: form.historical.map((row) => (row.key === key ? { ...row, ...patch } : row)),
    });
  }

  return (
    <TwView className="gap-3 rounded-3xl border border-outline p-4">
      <Text weight="bold" className="text-sm">
        {tf('paidTitle')}
      </Text>
      <Text className="text-xs text-on-surface-variant">{tf('paidHint')}</Text>
      {isFixedTerm(form.loanType) ? (
        <NumberInput
          maxDigits={4}
          label={tf('installmentsPaid')}
          placeholder="0"
          value={form.installmentsPaid}
          onValueChange={(installmentsPaid) => update({ installmentsPaid })}
          error={errorText(errors.installmentsPaid)}
        />
      ) : (
        <>
          {form.historical.map((row, index) => (
            <TwView key={row.key} className="gap-2 rounded-2xl bg-track p-3">
              <TwView className="flex-row items-center justify-between">
                <Text weight="medium" className="text-sm">
                  #{index + 1}
                </Text>
                <TwPressable
                  accessibilityRole="button"
                  accessibilityLabel={tf('removeHistorical', { number: index + 1 })}
                  onPress={() => update({ historical: form.historical.filter((r) => r.key !== row.key) })}
                  className="size-11 items-center justify-center rounded-full active:bg-accent"
                >
                  <Icon icon={Trash2} size={18} color="--expense" />
                </TwPressable>
              </TwView>
              <MoneyInput
                label={tf('historicalAmount')}
                value={row.amount}
                onValueChange={(amount) => updateRow(row.key, { amount })}
              />
              <DatePicker
                label={tf('historicalDate')}
                value={row.date || undefined}
                onChange={(day) => updateRow(row.key, { date: day ?? '' })}
                max={today}
                locale={locale}
                closeLabel={t('common.close')}
              />
              <Select
                label={tf('historicalAccount')}
                options={accountItems}
                value={row.accountId || null}
                onValueChange={(accountId) => updateRow(row.key, { accountId })}
                placeholder={tf('historicalAccountPlaceholder')}
                closeLabel={t('common.close')}
              />
            </TwView>
          ))}
          {errors.historical ? (
            <Text className="text-[13px] text-expense">{errorText(errors.historical)}</Text>
          ) : null}
          <Button
            variant="outline"
            size="sm"
            icon={Plus}
            label={tf('addHistorical')}
            onPress={() => update({ historical: [...form.historical, newHistoricalRow(today)] })}
          />
        </>
      )}
    </TwView>
  );
}
