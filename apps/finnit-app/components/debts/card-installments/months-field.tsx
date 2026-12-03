import * as React from 'react';
import { useTranslations } from 'use-intl';

import { INSTALLMENT_MONTHS } from '@finnit/core/debts/card-installments';
import { TwView } from '@finnit/ui-native/lib/tw';
import { NumberInput } from '@finnit/ui-native/components/ui/number-input';
import { Text } from '@finnit/ui-native/components/ui/text';
import { ToggleGroup } from '@finnit/ui-native/components/ui/toggle-group';

import type { CardInstallmentSectionProps } from './types';

const OTHER = 'other';

/** The purchase's months: the usual counts, or "Otro" to type one. */
export function MonthsField({ form, errors, update, errorText }: Omit<CardInstallmentSectionProps, 'currency'>) {
  const tf = useTranslations('debts.cardInstallments');
  const preset = INSTALLMENT_MONTHS.map(String).includes(form.months) ? form.months : '';
  const [customMonths, setCustomMonths] = React.useState(Boolean(form.months) && !preset);

  return (
    <TwView className="gap-2">
      <Text weight="medium" className="px-1 text-sm">
        {tf('months')}
      </Text>
      <ToggleGroup
        accessibilityLabel={tf('months')}
        value={customMonths ? OTHER : preset || null}
        options={[
          ...INSTALLMENT_MONTHS.map((count) => ({
            value: String(count),
            label: tf('monthsOption', { count }),
          })),
          { value: OTHER, label: tf('monthsOther') },
        ]}
        onValueChange={(value) => {
          if (value === OTHER) {
            setCustomMonths(true);
            return;
          }
          setCustomMonths(false);
          update({ months: value });
        }}
      />
      {customMonths ? (
        <NumberInput
          maxDigits={2}
          label={tf('months')}
          placeholder={tf('monthsPlaceholder')}
          value={form.months}
          onValueChange={(months) => update({ months })}
          error={errorText(errors.months)}
        />
      ) : errors.months ? (
        <Text className="px-1 text-[13px] text-expense">{errorText(errors.months)}</Text>
      ) : null}
    </TwView>
  );
}
