import { useTranslations } from 'use-intl';

import { asksInitialDue, initialDueDates, loanPreview } from '@finnit/core/debts/loan-form';
import { destinationOfMethod, type LendingMethod } from '@finnit/core/debts/types';
import { NumberInput } from '@finnit/ui-native/components/ui/number-input';
import { SwitchField } from '@finnit/ui-native/components/ui/switch-field';
import { ToggleGroup } from '@finnit/ui-native/components/ui/toggle-group';

import { ChargeDueFields, ChargeDuePreview } from '@/components/debts/charge-due-fields';
import { LendingMethodSelect } from '@/components/debts/lending-method-select';
import { useLocalizer } from '@/lib/i18n/i18n-provider';
import type { LoanSectionProps } from './types';

/**
 * A personal loan's "¿Cómo te prestó?" and, for its first amount (no
 * agreed payment), "¿Cuándo hay que pagarlo?": no deadline, a date, or at
 * months with the lender's card (installments, total or rate + VAT).
 */
export function LoanDueFields({ form, errors, update, errorText }: LoanSectionProps) {
  const { t } = useLocalizer();
  const tf = useTranslations('debts.loan');
  const asks = asksInitialDue(form);
  const months = asks && form.when === 'months';

  // Their card decides the destination (a purchase) and allows "A meses".
  function setMethod(lendingMethod: LendingMethod | '') {
    update({
      lendingMethod,
      ...(lendingMethod && { destination: destinationOfMethod(lendingMethod) }),
      ...(form.when === 'months' && lendingMethod !== 'credit_card' && { when: 'none' as const }),
    });
  }

  return (
    <>
      <LendingMethodSelect value={form.lendingMethod} onChange={setMethod} />
      {asks ? (
        <ChargeDueFields
          fields={form}
          method={form.lendingMethod}
          from={form.startDate}
          onChange={update}
          errors={{
            when: errorText(errors.when),
            dueDate: errorText(errors.dueDate),
            paymentDay: errorText(errors.paymentDay),
            firstMonth: errorText(errors.firstMonth),
          }}
        />
      ) : null}
      {months ? (
        <>
          <NumberInput
            maxDigits={4}
            label={t('debts.chargeDue.installments')}
            placeholder={tf('installmentsPlaceholder')}
            value={form.installments}
            onValueChange={(installments) => update({ installments })}
            error={errorText(errors.installments)}
          />
          <ToggleGroup
            accessibilityLabel={t('debts.charge.interest')}
            options={[
              { value: 'total_amount', label: t('debts.charge.interestTotal') },
              { value: 'rate', label: t('debts.charge.interestRate') },
            ]}
            value={form.interestMode === 'rate' ? 'rate' : 'total_amount'}
            onValueChange={(interestMode) => update({ interestMode })}
          />
          {form.interestMode === 'rate' ? (
            <>
              <NumberInput
                decimals={4}
                suffix="%"
                label={tf('rate')}
                placeholder={tf('ratePlaceholder')}
                value={form.rate}
                onValueChange={(rate) => update({ rate })}
                error={errorText(errors.rate)}
              />
              <SwitchField label={tf('vat')} hint={tf('vatHint')} checked={form.includesVat} onCheckedChange={(includesVat) => update({ includesVat })} />
            </>
          ) : null}
          <ChargeDuePreview dates={initialDueDates(form)} amount={loanPreview(form)?.installmentAmount ?? null} />
        </>
      ) : null}
    </>
  );
}
