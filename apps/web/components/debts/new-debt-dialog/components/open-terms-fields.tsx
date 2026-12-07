'use client';

import { useTranslations } from 'next-intl';

import { MoneyInput } from '@finnit/ui/components/ui/money-input';

import { SwitchField } from '@/components/finance/switch-field';
import { SelectField } from '@/components/recurring/select-field';
import { asksInitialDue } from '@finnit/core/debts/loan-form';
import { LOAN_FREQUENCIES } from '@finnit/core/debts/types';
import { useLocalizer } from '@/lib/i18n/client';
import {
  useLoanErrorText,
  type LoanSectionProps,
} from '../sections/loan-section-props';

/**
 * A personal loan's terms: the total to give back (optional) and, if
 * agreed, a payment and how often.
 */
export function OpenTermsFields({ form, errors, update }: LoanSectionProps) {
  const { t } = useLocalizer();
  const tf = useTranslations('debts.loan');
  const errorText = useLoanErrorText();
  // At months by rate the installments work the total out.
  const byRate =
    asksInitialDue(form) &&
    form.when === 'months' &&
    form.interestMode === 'rate';

  return (
    <>
      <div className={byRate ? 'hidden' : 'flex flex-col gap-1'}>
        <MoneyInput
          label={tf('personalTotal')}
          placeholder={tf('personalTotalPlaceholder')}
          value={form.totalToRepay}
          onValueChange={(value) => update({ totalToRepay: value })}
          error={errorText(errors.totalToRepay)}
        />
        <p className="px-1 text-xs text-on-surface-variant">
          {tf('personalTotalHint')}
        </p>
      </div>
      <SwitchField
        label={tf('hasSchedule')}
        hint={tf('hasScheduleHint')}
        checked={form.hasSchedule}
        onCheckedChange={(hasSchedule) => update({ hasSchedule })}
      />
      {form.hasSchedule ? (
        <div className="grid gap-4 sm:grid-cols-2">
          <MoneyInput
            label={tf('agreedPayment')}
            value={form.installmentAmount}
            onValueChange={(value) => update({ installmentAmount: value })}
            error={errorText(errors.installmentAmount)}
          />
          <SelectField
            label={tf('frequency')}
            value={form.frequency}
            options={LOAN_FREQUENCIES.map((f) => ({
              value: f,
              label: t(`debts.loanFrequencies.${f}`),
            }))}
            onChange={(frequency) => update({ frequency })}
          />
        </div>
      ) : null}
    </>
  );
}
