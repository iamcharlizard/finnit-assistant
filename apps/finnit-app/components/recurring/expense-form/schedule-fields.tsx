import { useTranslations } from 'use-intl';

import {
  RECURRING_FREQUENCIES,
  RECURRING_KINDS,
  TRACKING_MODES,
} from '@finnit/core/recurring/types';
import { TwView } from '@finnit/ui-native/lib/tw';
import { DatePicker } from '@finnit/ui-native/components/ui/date-picker';
import { NumberInput } from '@finnit/ui-native/components/ui/number-input';
import { Select } from '@finnit/ui-native/components/ui/select';
import { Text } from '@finnit/ui-native/components/ui/text';

import { useLocale } from '@/lib/i18n/i18n-provider';

import type { ExpenseFormSectionProps } from './types';

/** Kind, how it is tracked, how often and the dates of a recurring payment. */
export function ScheduleFields({
  form,
  errors,
  update,
  errorText,
}: ExpenseFormSectionProps) {
  const t = useTranslations();
  const tf = useTranslations('recurring.form');
  const tc = useTranslations('common');
  const { locale } = useLocale();

  return (
    <>
      <Select
        label={tf('kind')}
        options={RECURRING_KINDS.map((kind) => ({
          value: kind,
          label: t(`finance.recurringKinds.${kind}`),
        }))}
        value={form.kind}
        onValueChange={(kind) => update({ kind })}
        closeLabel={tc('close')}
      />
      <Select
        label={tf('trackingMode')}
        options={TRACKING_MODES.map((mode) => ({
          value: mode,
          label: t(`recurring.trackingModes.${mode}.label`),
          hint: t(`recurring.trackingModes.${mode}.help`),
        }))}
        value={form.trackingMode}
        onValueChange={(trackingMode) => update({ trackingMode })}
        closeLabel={tc('close')}
      />
      <TwView className="flex-row gap-3">
        <TwView className="flex-[2]">
          <Select
            label={tf('frequency')}
            options={RECURRING_FREQUENCIES.map((frequency) => ({
              value: frequency,
              label: t(`recurring.frequencies.${frequency}`),
            }))}
            value={form.frequency}
            onValueChange={(frequency) => update({ frequency })}
            closeLabel={tc('close')}
          />
        </TwView>
        <TwView className="flex-1">
          <NumberInput
            label={tf('interval')}
            value={form.interval}
            maxDigits={2}
            onValueChange={(interval) => update({ interval })}
            error={errorText(errors.interval)}
          />
        </TwView>
      </TwView>
      <Text className="-mt-2 px-1 text-xs text-on-surface-variant">
        {tf('intervalHint')}
      </Text>
      <DatePicker
        label={tf('startDate')}
        locale={locale}
        value={form.startDate || undefined}
        onChange={(day) => update({ startDate: day ?? '' })}
        placeholder={tf('datePlaceholder')}
        error={errorText(errors.startDate)}
        closeLabel={tc('close')}
      />
      <DatePicker
        label={tf('endDate')}
        locale={locale}
        value={form.endDate || undefined}
        onChange={(day) => update({ endDate: day ?? '' })}
        min={form.startDate || undefined}
        placeholder={tf('endDatePlaceholder')}
        error={errorText(errors.endDate)}
        clearable
        clearLabel={tf('clearEndDate')}
        closeLabel={tc('close')}
      />
    </>
  );
}
