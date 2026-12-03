'use client';

import { useTranslations } from 'next-intl';

import { MoneyInput } from '@finnit/ui/components/ui/money-input';
import { NumberInput } from '@finnit/ui/components/ui/number-input';

import { SwitchField } from '@/components/finance/switch-field';
import { SelectField } from '@/components/recurring/select-field';
import {
  LOAN_FREQUENCIES,
  LOAN_INTEREST_MODES,
} from '@finnit/core/debts/types';
import { useLocalizer } from '@/lib/i18n/client';
import {
  useLoanErrorText,
  type LoanSectionProps,
} from '../sections/loan-section-props';

/**
 * Fixed payments: how many and how often, and the interest given as a rate
 * (with VAT and, for institutional loans, a fee per payment), the total to
 * repay or each payment's amount.
 */
export function FixedTermsFields({ form, errors, update }: LoanSectionProps) {
  const { t } = useLocalizer();
  const tf = useTranslations('debts.loan');
  const errorText = useLoanErrorText();

  return (
    <>
      <div className="grid gap-4 sm:grid-cols-2">
        <NumberInput
          maxDigits={4}
          label={tf('installments')}
          placeholder={tf('installmentsPlaceholder')}
          value={form.installments}
          onValueChange={(value) => update({ installments: value })}
          error={errorText(errors.installments)}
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
      <SelectField
        label={tf('interestMode')}
        value={form.interestMode}
        options={LOAN_INTEREST_MODES.map((mode) => ({
          value: mode,
          label: t(`debts.interestModes.${mode}`),
        }))}
        onChange={(interestMode) => update({ interestMode })}
        hint={t(`debts.interestModeHints.${form.interestMode}`)}
      />
      {form.interestMode === 'rate' ? (
        <div className="flex flex-col gap-3">
          <NumberInput
            decimals={4}
            suffix="%"
            label={tf('rate')}
            placeholder={tf('ratePlaceholder')}
            value={form.rate}
            onValueChange={(value) => update({ rate: value })}
            error={errorText(errors.rate)}
          />
          <p className="-mt-2 px-1 text-xs text-on-surface-variant">
            {tf('rateHint')}
          </p>
          <SwitchField
            label={tf('vat')}
            hint={tf('vatHint')}
            checked={form.includesVat}
            onCheckedChange={(includesVat) => update({ includesVat })}
          />
          {form.loanType === 'institutional' ? (
            <>
              <div className="flex flex-col gap-1">
                <MoneyInput
                  label={tf('periodicFee')}
                  value={form.periodicFee}
                  onValueChange={(value) => update({ periodicFee: value })}
                  error={errorText(errors.periodicFee)}
                />
                <p className="px-1 text-xs text-on-surface-variant">
                  {tf('periodicFeeHint')}
                </p>
              </div>
              {form.periodicFee.trim() ? (
                <SwitchField
                  label={tf('periodicFeeAddVat')}
                  checked={form.periodicFeeAddVat}
                  onCheckedChange={(periodicFeeAddVat) =>
                    update({ periodicFeeAddVat })
                  }
                />
              ) : null}
            </>
          ) : null}
        </div>
      ) : null}
      {form.interestMode === 'total_amount' ? (
        <MoneyInput
          label={tf('totalToRepay')}
          value={form.totalToRepay}
          onValueChange={(value) => update({ totalToRepay: value })}
          error={errorText(errors.totalToRepay)}
        />
      ) : null}
      {form.interestMode === 'installment_amount' ? (
        <MoneyInput
          label={tf('installmentAmount')}
          value={form.installmentAmount}
          onValueChange={(value) => update({ installmentAmount: value })}
          error={errorText(errors.installmentAmount)}
        />
      ) : null}
    </>
  );
}
